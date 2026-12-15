-- Proposal only. Require reviewed ACLs, backup, transactional DDL and an installer
-- allowed to create and transfer ownership to a dedicated non-login role.
begin;
set local lock_timeout='3s';
do $$
declare r text;
begin
 foreach r in array array['anon','authenticated'] loop
  if not (select bool_and(relrowsecurity) from pg_class where oid in
     ('public.places'::regclass,'public.shops'::regclass)) or
     has_table_privilege(r,'public.places','insert,select,update') or
     has_any_column_privilege(r,'public.places','update') or
     has_column_privilege(r,'public.places','author_id','insert') then
   raise exception 'review existing table/column grants and RLS before installation';
  end if;
 end loop;
end $$;
create role musubu_editor_api nologin noinherit nobypassrls;
grant musubu_editor_api to current_user;
create schema musubu_category;
revoke all on schema musubu_category from public,anon,authenticated,service_role;
grant usage,create on schema musubu_category to musubu_editor_api;
grant usage on schema auth,public to musubu_editor_api;
grant execute on function auth.uid(),auth.jwt() to musubu_editor_api;

create table musubu_category.editors(
 user_id uuid primary key references auth.users(id) on delete cascade,
 official boolean not null default false, merchant boolean not null default false);
create table musubu_category.publications(
 shop_id text primary key references public.shops(shop_id) on delete cascade,
 reviewed_name text not null check(btrim(reviewed_name)<>''),
 reviewed_address text not null check(btrim(reviewed_address)<>''),
 reviewed_region text not null references public.tour_regions(id),
 reviewed_category text not null check(reviewed_category in ('meal','dessert','gift','stay')),
 latitude double precision not null check(latitude between -90 and 90),
 longitude double precision not null check(longitude between -180 and 180),
 reviewed_at timestamptz not null default now(),approved boolean not null default false);
revoke all on all tables in schema musubu_category from public,anon,authenticated,service_role;
alter table musubu_category.editors enable row level security;
alter table musubu_category.publications enable row level security;
grant select on musubu_category.editors,musubu_category.publications to musubu_editor_api;
grant update(reviewed_category) on musubu_category.publications to musubu_editor_api;
create policy internal_editor on musubu_category.editors for select to musubu_editor_api using(true);
create policy internal_listing on musubu_category.publications for select to musubu_editor_api using(approved);
create policy internal_change on musubu_category.publications for update to musubu_editor_api using(approved) with check(approved);

alter table public.places add column category_manual boolean not null default false,
 add column category_version bigint not null default 0;
alter table public.shops add column category_version bigint not null default 0;
create function musubu_category.advance() returns trigger language plpgsql set search_path='' as $$
begin
 new.category_version:=old.category_version+1;
 return new;
end $$;
create trigger musubu_category_version before update of category on public.places
 for each row execute function musubu_category.advance();
create trigger musubu_category_version before update of category on public.shops
 for each row execute function musubu_category.advance();

grant select(id,author_id,kind,category,status,is_example,story_key,name,region,address,latitude,longitude,category_version),
 update(category,category_manual) on public.places to musubu_editor_api;
grant select(shop_id,name,address,region,category,category_version,is_demo),update(category)
 on public.shops to musubu_editor_api;
grant select(id,bounds) on public.tour_regions to musubu_editor_api;
create policy internal_region on public.tour_regions for select to musubu_editor_api using(true);
create policy internal_places on public.places for select to musubu_editor_api using(status='approved' and not is_example);
create policy internal_edit on public.places for update to musubu_editor_api using(status='approved' and not is_example);
create policy internal_shop on public.shops for select to musubu_editor_api using(not is_demo);
create policy internal_shop_edit on public.shops for update to musubu_editor_api using(not is_demo);

create function musubu_category.edit(pid uuid,expected text,replacement text,revision bigint)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or replacement not in ('scenery','walk','photo','rest','local','other','meal','dessert','gift','stay') then return false; end if;
 perform 1 from public.places p where p.id=pid and p.category=expected and p.category_version=revision
  and p.status='approved' and not p.is_example and btrim(p.name)<>'시험용' and
  ((p.kind='resident' and p.author_id=actor and p.story_key is null) or
  (p.kind='official' and exists(select 1 from musubu_category.editors e
    where e.user_id=actor and e.official and (auth.jwt()->'is_anonymous')='false'::jsonb))) for update;
 if not found then return false; end if;
 if replacement is not null then
  update public.places set category=replacement,category_manual=true where id=pid;
  return found;
 end if;
 return true;
end $$;
create function public.edit_place_category(pid uuid,expected text,replacement text,revision bigint)
returns boolean language sql security invoker set search_path='' as $$
 select musubu_category.edit(pid,expected,replacement,revision)
$$;

-- No phone, hours, description, URL, product JSON or other unreviewed attributes.
create function musubu_category.directory() returns table(
 shop_id text,name text,address text,region text,category text,latitude double precision,
 longitude double precision,status text,is_demo boolean,category_version bigint)
language sql stable security definer set search_path='' as $$
 select s.shop_id,s.name,s.address,s.region,s.category,p.latitude,p.longitude,'approved'::text,false,s.category_version
 from public.shops s join musubu_category.publications p on p.shop_id=s.shop_id
 join public.tour_regions r on r.id=s.region
 where p.approved and not s.is_demo and btrim(s.name)<>'시험용' and s.name=p.reviewed_name
 and s.address=p.reviewed_address and s.region=p.reviewed_region and s.category=p.reviewed_category
 and p.latitude between (r.bounds->0->>0)::float8 and (r.bounds->1->>0)::float8
 and p.longitude between (r.bounds->0->>1)::float8 and (r.bounds->1->>1)::float8
 and not exists(select 1 from public.places a where a.region=s.region and a.status='approved' and not a.is_example
  and lower(regexp_replace(a.name,'[[:space:]]','','g'))=lower(regexp_replace(s.name,'[[:space:]]','','g'))
  and (a.address=s.address or ((a.latitude-p.latitude)*111320)^2+((a.longitude-p.longitude)*91000)^2<=3600))
 order by s.shop_id
$$;
create function public.approved_shop_directory() returns setof jsonb
language sql stable security invoker set search_path='' as $$
 select to_jsonb(d) from musubu_category.directory() d
$$;
create function musubu_category.shop(pid text,expected text,replacement text,revision bigint)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from musubu_category.editors e
   where e.user_id=auth.uid() and e.merchant and (auth.jwt()->'is_anonymous')='false'::jsonb) then return false; end if;
 if replacement is not null and replacement not in ('meal','dessert','gift','stay') then return false; end if;
 perform 1 from public.shops s join musubu_category.publications p on s.shop_id=p.shop_id
 where s.shop_id=pid and s.category=expected and s.category_version=revision and not s.is_demo and p.approved
 and s.name=p.reviewed_name and s.address=p.reviewed_address and s.region=p.reviewed_region
 and s.category=p.reviewed_category for update of s,p;
 if not found or not exists(select 1 from musubu_category.directory() d where d.shop_id=pid) then return false; end if;
 if replacement is not null then
  update public.shops set category=replacement where shop_id=pid;
  if not found then return false; end if;
  update musubu_category.publications set reviewed_category=replacement where shop_id=pid;
  if not found then raise exception 'listing changed'; end if;
 end if;
 return true;
end $$;
create function public.edit_shop_category(pid text,expected text,replacement text,revision bigint)
returns boolean language sql security invoker set search_path='' as $$
 select musubu_category.shop(pid,expected,replacement,revision)
$$;
alter function musubu_category.edit(uuid,text,text,bigint) owner to musubu_editor_api;
alter function musubu_category.shop(text,text,text,bigint) owner to musubu_editor_api;
alter function musubu_category.directory() owner to musubu_editor_api;
revoke create on schema musubu_category from musubu_editor_api;
revoke all on all functions in schema musubu_category from public,anon,authenticated,service_role;
revoke all on function public.edit_place_category(uuid,text,text,bigint),public.edit_shop_category(text,text,text,bigint),
 public.approved_shop_directory() from public,anon,authenticated,service_role;
-- Check inherited privileges as well as explicit default grants.
do $$
declare r text;
begin
 foreach r in array array['anon','authenticated','service_role'] loop
  if exists(select 1 from pg_proc p where (p.pronamespace='musubu_category'::regnamespace
    or p.oid in ('public.edit_shop_category(text,text,text,bigint)'::regprocedure,
      'public.edit_place_category(uuid,text,text,bigint)'::regprocedure,'public.approved_shop_directory()'::regprocedure))
    and has_function_privilege(r,p.oid,'execute')) then raise exception 'inherited execute'; end if;
 end loop;
end $$;
revoke musubu_editor_api from current_user;
commit;
