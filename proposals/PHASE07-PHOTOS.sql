-- PHASE 07-A §9 — place photo management. NOT APPLIED. Apply only after separate approval, in one transaction,
-- after proposals/PHASE07-PHOTOS-backup.sql, from the Supabase SQL Editor. Never with `supabase db push`.
-- Verified in a disposable PostgreSQL cluster by proposals/PHASE07-PHOTOS-isolated.sh.
--
-- What it adds (nothing existing is altered or dropped):
--   * private schema musubu_photos: settings (server switch, off), moderators, photos, removal requests, events,
--     cover_writes (the last image_url this feature wrote, so it never overwrites a value changed elsewhere)
--   * public SECURITY DEFINER RPCs place_photo_* (search_path pinned, every check on the server, auth.uid() only).
--     With the switch off every write RPC — moderator review and restore included — is refused.
--   * owner-only admin functions musubu_photos.admin_* for the SQL Editor (no grants; not reachable from the site)
--   * one storage INSERT policy: signed-in, non-guest users may upload to places/{place}/{their uid}/{uuid}.jpg
--     No storage UPDATE or DELETE policy is added. Files are deleted only by an operator in the Dashboard.
--   * backfill: today's user photos (places.image_url in the place-photos bucket) become cover rows.
-- Limits (decided 2026-12-15): 8 photos per place, 20 uploads per user per day, 1 MB per photo (checked on the real
-- storage object), guests refused, all buckets together kept under 800 MB of the free 1 GB.
begin;

create schema musubu_photos;
revoke all on schema musubu_photos from public, anon, authenticated;

create table musubu_photos.settings(
  id boolean primary key default true check (id),
  enabled boolean not null default false,                -- server switch; the client flag alone cannot open anything
  max_per_place integer not null default 8 check (max_per_place between 1 and 20),
  daily_uploads integer not null default 20 check (daily_uploads between 1 and 100),
  max_photo_bytes bigint not null default 1048576 check (max_photo_bytes between 1 and 1048576),
  storage_cap_bytes bigint not null default 838860800 check (storage_cap_bytes between 1 and 1000000000),
  pending_window interval not null default interval '1 hour', -- uploads not yet registered still count for this long
  public_base text not null default 'https://fzynbjgkictmlmuxfldl.supabase.co/storage/v1/object/public/place-photos/'
);
insert into musubu_photos.settings default values;

create table musubu_photos.moderators(
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);

create table musubu_photos.photos(
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.places(id) on delete cascade,
  path text unique check (path is null or path ~ '^places/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'),
  url text not null,
  bytes bigint,
  is_cover boolean not null default false,
  is_protected boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid,
  delete_reason text check (delete_reason in ('remove','approve','hide')),
  purged_at timestamptz                                  -- file deleted in the Dashboard: no longer restorable
);
create unique index photos_one_cover on musubu_photos.photos(place_id) where is_cover and deleted_at is null;
create index photos_place on musubu_photos.photos(place_id) where deleted_at is null;
create index photos_creator on musubu_photos.photos(created_by, created_at);

create table musubu_photos.removal_requests(
  id uuid primary key default gen_random_uuid(),
  photo_id uuid not null references musubu_photos.photos(id) on delete cascade,
  requested_by uuid not null,
  reason text not null check (char_length(btrim(reason)) between 2 and 300),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid
);
create unique index removal_one_pending on musubu_photos.removal_requests(photo_id, requested_by) where status='pending';

create table musubu_photos.events(
  id bigint generated always as identity primary key,
  photo_id uuid,
  place_id uuid not null,
  action text not null check (action in ('backfill','add','remove','request','approve','reject','cover','restore','hide','purge','cover_conflict')),
  actor uuid,
  detail jsonb not null default '{}'::jsonb,
  at timestamptz not null default now()
);

-- The last places.image_url value this feature wrote (or found at backfill). Used so that neither cover sync nor the
-- rollback overwrites an image_url that something else changed later.
create table musubu_photos.cover_writes(
  place_id uuid primary key references public.places(id) on delete cascade,
  written text,
  previous text,
  at timestamptz not null default now()
);

alter table musubu_photos.settings enable row level security;
alter table musubu_photos.moderators enable row level security;
alter table musubu_photos.photos enable row level security;
alter table musubu_photos.removal_requests enable row level security;
alter table musubu_photos.events enable row level security;
alter table musubu_photos.cover_writes enable row level security;
-- No policies and no grants: the tables are reached only through the functions below.

-- The signed-in, non-guest user, or null.
create function musubu_photos.actor() returns uuid
language sql stable security definer set search_path='' as $$
  select case when coalesce((auth.jwt()->>'is_anonymous')::boolean, true) then null else auth.uid() end
$$;
create function musubu_photos.is_moderator(u uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select u is not null and exists(select 1 from musubu_photos.moderators m where m.user_id=u)
$$;
create function musubu_photos.place_open(pid uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.places p where p.id=pid and p.status='approved' and not coalesce(p.is_example,false))
$$;
create function musubu_photos.enabled() returns boolean
language sql stable security definer set search_path='' as $$ select s.enabled from musubu_photos.settings s $$;
create function musubu_photos.require_enabled() returns void
language plpgsql stable security definer set search_path='' as $$
begin if not musubu_photos.enabled() then raise exception 'photo_editing_off' using errcode='42501'; end if; end $$;

-- Lock order, everywhere: place first, then user. Transaction-scoped, released at commit or rollback.
create function musubu_photos.lock_place(pid uuid) returns void
language sql security definer set search_path='' as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('musubu-photo-place:'||pid::text, 0))
$$;
create function musubu_photos.lock_user(u uuid) returns void
language sql security definer set search_path='' as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('musubu-photo-user:'||u::text, 0))
$$;

-- Real storage usage of the project (all buckets), from the objects' own metadata.
create function musubu_photos.storage_bytes() returns bigint
language sql stable security definer set search_path='' as $$
  select coalesce(sum(nullif(o.metadata->>'size','')::bigint),0)::bigint from storage.objects o
$$;
-- Active photos of a place plus recent uploads into it that are not registered (yet).
create function musubu_photos.place_count(pid uuid) returns integer
language sql stable security definer set search_path='' as $$
  select (select count(*) from musubu_photos.photos f where f.place_id=pid and f.deleted_at is null)::int
       + (select count(*) from storage.objects o, musubu_photos.settings s
          where o.bucket_id='place-photos' and o.name like 'places/'||pid::text||'/%'
            and o.created_at > now()-s.pending_window
            and not exists(select 1 from musubu_photos.photos f where f.path=o.name))::int
$$;

-- Storage upload gate (used by the storage policy): switch on, approved place, room left in the place, the user's
-- daily uploads counted on the real storage objects (failed registrations included), and project storage room.
create function musubu_photos.upload_allowed(pid_text text) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare pid uuid; s musubu_photos.settings; a uuid := musubu_photos.actor();
begin
  if a is null or pid_text !~ '^[0-9a-f-]{36}$' then return false; end if;
  pid := pid_text::uuid; select * into s from musubu_photos.settings;
  if not s.enabled or not musubu_photos.place_open(pid) then return false; end if;
  if musubu_photos.place_count(pid) >= s.max_per_place then return false; end if;
  if (select count(*) from storage.objects o where o.bucket_id='place-photos' and o.name like 'places/%/'||a::text||'/%'
      and o.created_at > now()-interval '1 day') >= s.daily_uploads then return false; end if;
  return musubu_photos.storage_bytes() + s.max_photo_bytes <= s.storage_cap_bytes;
end $$;

-- Keep places.image_url equal to the active cover, but only while image_url still holds what this feature last wrote
-- (or is empty). A value changed elsewhere is left alone and logged as cover_conflict. Returns the previous value.
create function musubu_photos.sync_cover(pid uuid) returns text
language plpgsql security definer set search_path='' as $$
declare cur text; after text; w musubu_photos.cover_writes;
begin
  select p.image_url into cur from public.places p where p.id=pid for update;
  select f.url into after from musubu_photos.photos f where f.place_id=pid and f.is_cover and f.deleted_at is null;
  select * into w from musubu_photos.cover_writes c where c.place_id=pid;
  if cur is not distinct from after then return cur; end if;
  if cur is not null and (w.place_id is null or cur is distinct from w.written) then
    insert into musubu_photos.events(place_id,action,detail) values (pid,'cover_conflict',jsonb_build_object('image_url',cur,'wanted',after));
    return cur;
  end if;
  update public.places set image_url=after where id=pid;
  insert into musubu_photos.cover_writes(place_id,written,previous) values (pid,after,cur)
    on conflict (place_id) do update set written=excluded.written, previous=excluded.previous, at=now();
  return cur;
end $$;

-- Soft delete (the file stays until an operator purges it). Caller holds the place lock.
create function musubu_photos.soft_delete(photo uuid, a uuid, why text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare f musubu_photos.photos; before text; next_cover uuid;
begin
  update musubu_photos.photos set deleted_at=now(), deleted_by=a, delete_reason=why, is_cover=false
    where id=photo and deleted_at is null returning * into f;
  if f.id is null then raise exception 'photo_not_found' using errcode='P0002'; end if;
  if not exists(select 1 from musubu_photos.photos x where x.place_id=f.place_id and x.is_cover and x.deleted_at is null) then
    select x.id into next_cover from musubu_photos.photos x where x.place_id=f.place_id and x.deleted_at is null order by x.created_at desc limit 1;
    if next_cover is not null then update musubu_photos.photos set is_cover=true where id=next_cover; end if;
  end if;
  before := musubu_photos.sync_cover(f.place_id);
  insert into musubu_photos.events(photo_id,place_id,action,actor,detail)
    values (f.id,f.place_id,why,a,jsonb_build_object('previous_image_url',before,'new_cover',next_cover));
  return jsonb_build_object('removed',f.id,'cover',next_cover);
end $$;

-- Restore a soft-deleted photo whose file still exists. Caller holds the place lock and has checked permission.
create function musubu_photos.undelete(photo uuid, a uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare f musubu_photos.photos; s musubu_photos.settings;
begin
  select * into s from musubu_photos.settings;
  select * into f from musubu_photos.photos x where x.id=photo and x.deleted_at is not null;
  if f.id is null then raise exception 'photo_not_found' using errcode='P0002'; end if;
  if f.purged_at is not null or (f.path is not null and not exists(select 1 from storage.objects o where o.bucket_id='place-photos' and o.name=f.path)) then
    raise exception 'file_purged' using errcode='P0002'; end if;
  if (select count(*) from musubu_photos.photos x where x.place_id=f.place_id and x.deleted_at is null) >= s.max_per_place then
    raise exception 'photo_limit' using errcode='54000'; end if;
  update musubu_photos.photos set deleted_at=null, deleted_by=null, delete_reason=null where id=photo;
  if not exists(select 1 from musubu_photos.photos x where x.place_id=f.place_id and x.is_cover and x.deleted_at is null) then
    update musubu_photos.photos set is_cover=true where id=photo; perform musubu_photos.sync_cover(f.place_id);
  end if;
  insert into musubu_photos.events(photo_id,place_id,action,actor) values (photo,f.place_id,'restore',a);
  return jsonb_build_object('restored',photo);
end $$;

-- Public reading: active photos of an approved place, with what the caller may do to each.
create function public.place_photo_list(pid uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a uuid := musubu_photos.actor(); mod boolean := musubu_photos.is_moderator(musubu_photos.actor()); s musubu_photos.settings; author uuid; kind text;
begin
  if not musubu_photos.place_open(pid) then return jsonb_build_object('photos','[]'::jsonb,'can_add',false,'can_cover',false); end if;
  select * into s from musubu_photos.settings; select p.author_id, p.kind into author, kind from public.places p where p.id=pid;
  return jsonb_build_object(
    'enabled', s.enabled,
    'max', s.max_per_place,
    'can_add', s.enabled and a is not null and musubu_photos.upload_allowed(pid::text),
    'can_cover', s.enabled and kind<>'official' and (mod or (a is not null and a=author)),
    'photos', coalesce((select jsonb_agg(jsonb_build_object(
        'id',f.id,'url',f.url,'is_cover',f.is_cover,'protected',f.is_protected,'mine',a is not null and f.created_by=a,
        'can_remove', s.enabled and not f.is_protected and (mod or (a is not null and f.created_by=a)),
        'can_request', s.enabled and not f.is_protected and a is not null and f.created_by is distinct from a and not mod,
        'requested', exists(select 1 from musubu_photos.removal_requests r where r.photo_id=f.id and r.requested_by=a and r.status='pending'))
      order by f.is_cover desc, f.created_at)
      from musubu_photos.photos f where f.place_id=pid and f.deleted_at is null), '[]'::jsonb));
end $$;

-- Register an uploaded object. Locks place then user, then re-checks every limit on the real object.
create function public.place_photo_add(pid uuid, object_path text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid := musubu_photos.actor(); s musubu_photos.settings; o record; new_id uuid; cover boolean;
begin
  perform musubu_photos.require_enabled();
  if a is null then raise exception 'sign_in_required' using errcode='42501'; end if;
  if object_path is null or object_path !~ ('^places/'||pid::text||'/'||a::text||'/[0-9a-f-]{36}\.jpg$') then raise exception 'bad_path' using errcode='22023'; end if;
  if not musubu_photos.place_open(pid) then raise exception 'place_closed' using errcode='42501'; end if;
  perform musubu_photos.lock_place(pid);
  perform musubu_photos.lock_user(a);
  select * into s from musubu_photos.settings;
  select x.name, coalesce(x.owner_id, x.owner::text) as owner_text, nullif(x.metadata->>'size','')::bigint as bytes, x.metadata->>'mimetype' as mime
    into o from storage.objects x where x.bucket_id='place-photos' and x.name=object_path;
  if o.name is null then raise exception 'upload_missing' using errcode='P0002'; end if;
  if o.owner_text is distinct from a::text then raise exception 'not_owner' using errcode='42501'; end if;
  if o.bytes is null or o.bytes > s.max_photo_bytes or o.mime is distinct from 'image/jpeg' then raise exception 'bad_file' using errcode='22023'; end if;
  if (select count(*) from musubu_photos.photos f where f.place_id=pid and f.deleted_at is null) >= s.max_per_place then
    raise exception 'photo_limit' using errcode='54000'; end if;
  if (select count(*) from musubu_photos.photos f where f.created_by=a and f.created_at > now()-interval '1 day') >= s.daily_uploads then
    raise exception 'daily_limit' using errcode='54000'; end if;
  cover := not exists(select 1 from musubu_photos.photos f where f.place_id=pid and f.is_cover and f.deleted_at is null)
           and (select p.image_url is null from public.places p where p.id=pid);
  insert into musubu_photos.photos(place_id,path,url,bytes,is_cover,created_by)
    values (pid,object_path,s.public_base||object_path,o.bytes,cover,a) returning photos.id into new_id;
  if cover then perform musubu_photos.sync_cover(pid); end if;
  insert into musubu_photos.events(photo_id,place_id,action,actor,detail) values (new_id,pid,'add',a,jsonb_build_object('bytes',o.bytes));
  return jsonb_build_object('id',new_id,'is_cover',cover);
end $$;

create function public.place_photo_remove(photo uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid := musubu_photos.actor(); f musubu_photos.photos;
begin
  perform musubu_photos.require_enabled();
  select * into f from musubu_photos.photos x where x.id=photo;
  if f.id is null then raise exception 'photo_not_found' using errcode='P0002'; end if;
  perform musubu_photos.lock_place(f.place_id);
  select * into f from musubu_photos.photos x where x.id=photo and x.deleted_at is null;
  if f.id is null then raise exception 'photo_not_found' using errcode='P0002'; end if;
  if f.is_protected or a is null or not (f.created_by=a or musubu_photos.is_moderator(a)) then
    raise exception 'not_allowed' using errcode='42501'; end if;
  return musubu_photos.soft_delete(photo,a,'remove');
end $$;

create function public.place_photo_request_removal(photo uuid, reason text) returns uuid
language plpgsql security definer set search_path='' as $$
declare a uuid := musubu_photos.actor(); f musubu_photos.photos; rid uuid;
begin
  perform musubu_photos.require_enabled();
  select * into f from musubu_photos.photos x where x.id=photo and x.deleted_at is null;
  if f.id is null then raise exception 'photo_not_found' using errcode='P0002'; end if;
  if a is null or f.is_protected or f.created_by=a then raise exception 'not_allowed' using errcode='42501'; end if;
  insert into musubu_photos.removal_requests(photo_id,requested_by,reason) values (photo,a,btrim(reason)) returning id into rid;
  insert into musubu_photos.events(photo_id,place_id,action,actor,detail) values (photo,f.place_id,'request',a,jsonb_build_object('request',rid));
  return rid;
end $$;

create function musubu_photos.review(request uuid, approve boolean, a uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r musubu_photos.removal_requests; pid uuid;
begin
  select f.place_id into pid from musubu_photos.removal_requests q join musubu_photos.photos f on f.id=q.photo_id where q.id=request;
  if pid is null then raise exception 'request_not_found' using errcode='P0002'; end if;
  perform musubu_photos.lock_place(pid);
  update musubu_photos.removal_requests set status=case when approve then 'approved' else 'rejected' end, reviewed_at=now(), reviewed_by=a
    where id=request and status='pending' returning * into r;
  if r.id is null then raise exception 'request_not_found' using errcode='P0002'; end if;
  if approve then
    -- one decision closes every pending request on the same photo
    update musubu_photos.removal_requests set status='approved', reviewed_at=now(), reviewed_by=a where photo_id=r.photo_id and status='pending';
    if exists(select 1 from musubu_photos.photos f where f.id=r.photo_id and f.deleted_at is null and not f.is_protected) then
      return musubu_photos.soft_delete(r.photo_id,a,'approve');
    end if;
  end if;
  insert into musubu_photos.events(photo_id,place_id,action,actor,detail) values (r.photo_id,pid,case when approve then 'approve' else 'reject' end,a,jsonb_build_object('request',r.id));
  return jsonb_build_object('request',r.id,'status',r.status);
end $$;

create function public.place_photo_review(request uuid, approve boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid := musubu_photos.actor();
begin
  perform musubu_photos.require_enabled();
  if not musubu_photos.is_moderator(a) then raise exception 'not_allowed' using errcode='42501'; end if;
  return musubu_photos.review(request,approve,a);
end $$;

create function public.place_photo_set_cover(photo uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid := musubu_photos.actor(); f musubu_photos.photos; before text;
begin
  perform musubu_photos.require_enabled();
  select * into f from musubu_photos.photos x where x.id=photo;
  if f.id is null then raise exception 'photo_not_found' using errcode='P0002'; end if;
  perform musubu_photos.lock_place(f.place_id);
  select * into f from musubu_photos.photos x where x.id=photo and x.deleted_at is null;
  if f.id is null then raise exception 'photo_not_found' using errcode='P0002'; end if;
  if a is null or exists(select 1 from public.places p where p.id=f.place_id and p.kind='official')
     or not (musubu_photos.is_moderator(a) or exists(select 1 from public.places p where p.id=f.place_id and p.author_id=a)) then
    raise exception 'not_allowed' using errcode='42501'; end if;
  update musubu_photos.photos set is_cover=false where place_id=f.place_id and is_cover and id<>photo;
  update musubu_photos.photos set is_cover=true where id=photo;
  before := musubu_photos.sync_cover(f.place_id);
  insert into musubu_photos.events(photo_id,place_id,action,actor,detail) values (photo,f.place_id,'cover',a,jsonb_build_object('previous_image_url',before));
  return jsonb_build_object('cover',photo);
end $$;

-- Moderators only (read): pending removal requests (requester ids are not returned).
create function public.place_photo_requests() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not musubu_photos.is_moderator(musubu_photos.actor()) then raise exception 'not_allowed' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'photo',r.photo_id,'place',f.place_id,'url',f.url,'reason',r.reason,'created_at',r.created_at) order by r.created_at)
    from musubu_photos.removal_requests r join musubu_photos.photos f on f.id=r.photo_id where r.status='pending'), '[]'::jsonb);
end $$;

-- Moderators only: undo a removal from history (switch must be on; the file must still exist).
create function public.place_photo_restore(photo uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid := musubu_photos.actor(); pid uuid;
begin
  perform musubu_photos.require_enabled();
  if not musubu_photos.is_moderator(a) then raise exception 'not_allowed' using errcode='42501'; end if;
  select f.place_id into pid from musubu_photos.photos f where f.id=photo;
  if pid is null then raise exception 'photo_not_found' using errcode='P0002'; end if;
  perform musubu_photos.lock_place(pid);
  return musubu_photos.undelete(photo,a);
end $$;

-- ---------- Operator tools for the Supabase SQL Editor (owner only: no grants, not callable from the site) ----------
-- Pending removal requests with the place name and photo URL.
create function musubu_photos.admin_pending()
returns table(request uuid, photo uuid, place uuid, place_name text, url text, reason text, requested_at timestamptz, requests_on_photo bigint)
language sql stable set search_path='' as $$
  select r.id, f.id, f.place_id, p.name, f.url, r.reason, r.created_at,
         count(*) over (partition by r.photo_id)
  from musubu_photos.removal_requests r join musubu_photos.photos f on f.id=r.photo_id join public.places p on p.id=f.place_id
  where r.status='pending' order by r.created_at
$$;
-- Approve (true) or reject (false) one request. Refused while the switch is off, like the RPC.
create function musubu_photos.admin_review(request uuid, approve boolean) returns jsonb
language plpgsql set search_path='' as $$
begin perform musubu_photos.require_enabled(); return musubu_photos.review(request,approve,null); end $$;
-- Restore a removed photo whose file still exists. Refused while the switch is off.
create function musubu_photos.admin_restore(photo uuid) returns jsonb
language plpgsql set search_path='' as $$
declare pid uuid;
begin
  perform musubu_photos.require_enabled();
  select f.place_id into pid from musubu_photos.photos f where f.id=photo;
  if pid is null then raise exception 'photo_not_found' using errcode='P0002'; end if;
  perform musubu_photos.lock_place(pid);
  return musubu_photos.undelete(photo,null);
end $$;
-- Emergency: hide a photo from the site at once, even with the switch off (e.g. a privacy complaint). Logged.
create function musubu_photos.admin_hide(photo uuid) returns jsonb
language plpgsql set search_path='' as $$
declare pid uuid;
begin
  select f.place_id into pid from musubu_photos.photos f where f.id=photo;
  if pid is null then raise exception 'photo_not_found' using errcode='P0002'; end if;
  perform musubu_photos.lock_place(pid);
  return musubu_photos.soft_delete(photo,null,'hide');
end $$;
-- Files to delete in Dashboard → Storage → place-photos: uploads never registered (older than min_age), photos
-- removed for a rights reason (approved request or emergency hide: delete promptly), and photos removed by their
-- owner more than keep_days ago. Official/backfilled photos without a path are never listed.
create function musubu_photos.admin_files_to_delete(min_age interval default interval '1 day', keep_days integer default 30)
returns table(object_path text, why text, since timestamptz, bytes bigint)
language sql stable set search_path='' as $$
  select o.name, 'unregistered upload', o.created_at, nullif(o.metadata->>'size','')::bigint
  from storage.objects o
  where o.bucket_id='place-photos' and o.name ~ '^places/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    and o.created_at < now()-min_age and not exists(select 1 from musubu_photos.photos f where f.path=o.name)
  union all
  select f.path, case when f.delete_reason in ('approve','hide') then 'removed: '||f.delete_reason else 'removed by owner' end, f.deleted_at, f.bytes
  from musubu_photos.photos f
  where f.deleted_at is not null and f.purged_at is null and f.path is not null
    and (f.delete_reason in ('approve','hide') or f.deleted_at < now()-make_interval(days=>keep_days))
    and exists(select 1 from storage.objects o where o.bucket_id='place-photos' and o.name=f.path)
  order by 3
$$;
-- After deleting files in the Dashboard: mark removed photos whose file is gone as purged (no longer restorable).
create function musubu_photos.admin_mark_purged() returns integer
language plpgsql set search_path='' as $$
declare n integer;
begin
  with gone as (
    update musubu_photos.photos f set purged_at=now()
    where f.deleted_at is not null and f.purged_at is null and f.path is not null
      and not exists(select 1 from storage.objects o where o.bucket_id='place-photos' and o.name=f.path)
    returning f.id, f.place_id)
  insert into musubu_photos.events(photo_id,place_id,action) select id, place_id, 'purge' from gone;
  get diagnostics n = row_count;
  return n;
end $$;
-- Usage against the limits.
create function musubu_photos.admin_usage() returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('enabled',s.enabled,'storage_bytes',musubu_photos.storage_bytes(),'storage_cap_bytes',s.storage_cap_bytes,
    'active_photos',(select count(*) from musubu_photos.photos where deleted_at is null),
    'removed_not_purged',(select count(*) from musubu_photos.photos where deleted_at is not null and purged_at is null),
    'pending_requests',(select count(*) from musubu_photos.removal_requests where status='pending'),
    'cover_conflicts',(select count(*) from musubu_photos.events where action='cover_conflict'))
  from musubu_photos.settings s
$$;

revoke all on all functions in schema musubu_photos from public, anon, authenticated;
grant usage on schema musubu_photos to authenticated;
grant execute on function musubu_photos.upload_allowed(text) to authenticated; -- storage policy only
revoke all on function public.place_photo_list(uuid), public.place_photo_add(uuid,text), public.place_photo_remove(uuid),
  public.place_photo_request_removal(uuid,text), public.place_photo_review(uuid,boolean), public.place_photo_set_cover(uuid),
  public.place_photo_restore(uuid), public.place_photo_requests() from public;
grant execute on function public.place_photo_list(uuid) to anon, authenticated;
grant execute on function public.place_photo_add(uuid,text), public.place_photo_remove(uuid), public.place_photo_request_removal(uuid,text),
  public.place_photo_review(uuid,boolean), public.place_photo_set_cover(uuid), public.place_photo_restore(uuid), public.place_photo_requests() to authenticated;
-- Supabase grants EXECUTE on new public functions to anon by default (revoking from PUBLIC does not remove it):
-- remove it explicitly so guests without a session can only list. Applied to production with A단계 (2026-12-15).
revoke all on function public.place_photo_add(uuid,text), public.place_photo_remove(uuid),
  public.place_photo_request_removal(uuid,text), public.place_photo_review(uuid,boolean), public.place_photo_set_cover(uuid),
  public.place_photo_restore(uuid), public.place_photo_requests() from anon;

-- Uploads: signed-in non-guest users, into places/{approved place}/{own uid}/{uuid}.jpg (the bucket itself stays
-- public, JPEG only, 1 MB; place_photo_add re-checks size, type and owner on the stored object).
create policy musubu_place_photo_member_insert on storage.objects for insert to authenticated with check (
  bucket_id='place-photos'
  and name ~ '^places/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
  and (storage.foldername(name))[3]=(select auth.uid())::text
  and musubu_photos.upload_allowed((storage.foldername(name))[2])
);

-- Backfill today's user photos as covers. Authors are kept only when they are signed-in (non-guest) auth users.
insert into musubu_photos.photos(place_id,url,is_cover,is_protected,created_by)
select p.id, p.image_url, true, p.kind='official',
  case when exists(select 1 from auth.users u where u.id=p.author_id and not coalesce(u.is_anonymous,false)) then p.author_id end
from public.places p, musubu_photos.settings s
where p.image_url like s.public_base||'%' and p.status='approved' and not coalesce(p.is_example,false);
insert into musubu_photos.cover_writes(place_id,written,previous)
select f.place_id, f.url, f.url from musubu_photos.photos f;
insert into musubu_photos.events(photo_id,place_id,action,detail)
select f.id, f.place_id, 'backfill', jsonb_build_object('image_url',f.url) from musubu_photos.photos f;

commit;
