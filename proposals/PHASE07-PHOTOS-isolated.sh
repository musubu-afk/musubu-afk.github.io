#!/usr/bin/env bash
# PHASE 07-A §9 — verify PHASE07-PHOTOS{-backup,,-rollback}.sql in a disposable PostgreSQL cluster.
# Creates a throwaway cluster on a Unix socket in a temp directory; never connects to any existing database.
# Run from the checkout as root (the cluster runs as the local `postgres` user) or as a non-root user.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
bin=$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)
root=$(mktemp -d /tmp/musubu-photos-XXXX); chmod 777 "$root"
as(){ if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
cleanup(){ as "$bin/pg_ctl" -D "$root/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$root"; }
trap cleanup EXIT
as "$bin/initdb" -U fixture -D "$root/data" -E UTF8 -A trust --no-locale >/dev/null
as "$bin/pg_ctl" -D "$root/data" -l "$root/server.log" -o "-k $root -c listen_addresses=''" start >/dev/null
psql_(){ as "$bin/psql" -h "$root" -U fixture -d postgres -v ON_ERROR_STOP=1 -q -X "$@"; }

# Minimal stand-ins for Supabase: roles, auth.uid()/jwt() from session settings, storage.objects with RLS.
psql_ <<'SQL'
create role anon; create role authenticated; create role service_role;
create extension if not exists pgcrypto;
create schema auth; create schema storage;
create table auth.users(id uuid primary key, is_anonymous boolean not null default false);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('is_anonymous',coalesce(nullif(current_setting('test.guest',true),''),'true')::boolean)$$;
grant usage on schema auth, storage to anon, authenticated;
grant execute on all functions in schema auth to anon, authenticated;
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, owner_id text, unique(bucket_id,name));
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1]$$;
grant execute on function storage.foldername(text) to anon, authenticated;
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to anon, authenticated;
create policy musubu_place_photo_read on storage.objects for select using (bucket_id='place-photos');
create policy musubu_place_photo_insert on storage.objects for insert with check (bucket_id='place-photos'
  and (storage.foldername(name))[1]=((current_setting('request.headers',true))::jsonb->>'x-musubu-visitor')
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$');
create table public.places(id uuid primary key, kind text not null default 'resident', author_id uuid, status text not null default 'approved',
  is_example boolean not null default false, image_url text);
grant select on public.places to anon, authenticated;
-- u1 guest, u2 author (Google), u3 other member, u4 moderator; v = old visitor id that is not an auth user
insert into auth.users values ('00000000-0000-0000-0000-000000000001',true),('00000000-0000-0000-0000-000000000002',false),
  ('00000000-0000-0000-0000-000000000003',false),('00000000-0000-0000-0000-000000000004',false);
insert into public.places values
 ('10000000-0000-0000-0000-000000000001','resident','00000000-0000-0000-0000-000000000002','approved',false,'https://fzynbjgkictmlmuxfldl.supabase.co/storage/v1/object/public/place-photos/v/legacy1.jpg'),
 ('10000000-0000-0000-0000-000000000002','official',null,'approved',false,'https://fzynbjgkictmlmuxfldl.supabase.co/storage/v1/object/public/place-photos/v/official.jpg'),
 ('10000000-0000-0000-0000-000000000003','resident','00000000-0000-0000-0000-000000000003','approved',true,null),
 ('10000000-0000-0000-0000-000000000004','resident','00000000-0000-0000-0000-000000000003','approved',false,null),
 ('10000000-0000-0000-0000-000000000005','resident','aaaaaaaa-0000-0000-0000-00000000000a','approved',false,'https://fzynbjgkictmlmuxfldl.supabase.co/storage/v1/object/public/place-photos/v/legacy5.jpg'),
 ('10000000-0000-0000-0000-000000000006','official',null,'approved',false,'assets/local.jpg');
-- Test helpers (invoker rights): run a statement and return its SQLSTATE, or 'ok'.
create function public.t_err(stmt text) returns text language plpgsql as $$begin execute stmt; return 'ok'; exception when others then return sqlstate||':'||sqlerrm; end$$;
create function public.t_is(got anyelement, want anyelement, msg text) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL %: got % want %', msg, got, want; end if; raise notice 'ok  %', msg; end$$;
grant execute on function public.t_err(text), public.t_is(anyelement,anyelement,text) to anon, authenticated;
SQL

psql_ -f "$here/PHASE07-PHOTOS-backup.sql"
psql_ -f "$here/PHASE07-PHOTOS.sql"
psql_ -c "insert into musubu_photos.moderators values ('00000000-0000-0000-0000-000000000004')"

# Scenarios. `as_user N` switches role and identity the way PostgREST would.
psql_ <<'SQL' 2>&1 | grep -E 'NOTICE|ERROR|FAIL' | sed 's/^.*NOTICE:  //'
\set P1 '''10000000-0000-0000-0000-000000000001'''
\set P2 '''10000000-0000-0000-0000-000000000002'''
\set P3 '''10000000-0000-0000-0000-000000000003'''
\set P4 '''10000000-0000-0000-0000-000000000004'''
\set P5 '''10000000-0000-0000-0000-000000000005'''
-- Backfill
select t_is((select count(*) from musubu_photos.photos)::int, 3, 'backfill: three bucket covers, local assets skipped');
select t_is((select created_by::text from musubu_photos.photos where place_id=:P1), '00000000-0000-0000-0000-000000000002', 'backfill keeps a member author');
select t_is((select created_by from musubu_photos.photos where place_id=:P5), null::uuid, 'backfill drops a visitor id that is not an auth user');
select t_is((select is_protected from musubu_photos.photos where place_id=:P2), true, 'official photo is protected');
select t_is((select count(*) from musubu_photos_backup.places_image_url)::int, 6, 'backup holds every place');

-- Switch off: reading works, nothing else does
set role anon; set test.uid=''; set test.guest='true';
select t_is(jsonb_array_length(public.place_photo_list(:P1)->'photos'), 1, 'anon can read photos of an approved place');
select t_is(jsonb_array_length(public.place_photo_list(:P3)->'photos'), 0, 'example place lists nothing');
select t_is(left(t_err('select public.place_photo_add('||quote_literal(:P1)||',''x'')'),5), '42501', 'anon cannot call add');
reset role; set role authenticated; set test.uid='00000000-0000-0000-0000-000000000002'; set test.guest='false';
select t_is((public.place_photo_list(:P1)->'photos'->0->>'can_remove')::boolean, false, 'switch off: no remove offered');
select t_is(t_err('select public.place_photo_remove((select id from musubu_photos.photos limit 1))') like '42501%', true, 'switch off: members cannot reach the tables');
select t_is(t_err('select public.place_photo_set_cover(''00000000-0000-0000-0000-000000000000'')') like '42501:photo_editing_off%', true, 'switch off: cover refused');
select t_is(t_err('insert into storage.objects(bucket_id,name) values (''place-photos'',''places/10000000-0000-0000-0000-000000000004/00000000-0000-0000-0000-000000000002/20000000-0000-0000-0000-000000000001.jpg'')') like '42501%', true, 'switch off: upload refused by storage policy');
reset role; update musubu_photos.settings set enabled=true;

-- Guests
set role authenticated; set test.uid='00000000-0000-0000-0000-000000000001'; set test.guest='true';
select t_is(t_err('insert into storage.objects(bucket_id,name) values (''place-photos'',''places/10000000-0000-0000-0000-000000000004/00000000-0000-0000-0000-000000000001/20000000-0000-0000-0000-000000000009.jpg'')') like '42501%', true, 'guest cannot upload');
select t_is(t_err('select public.place_photo_add('||quote_literal(:P4)||',''places/x'')') like '42501:sign_in_required%', true, 'guest cannot add');
select t_is((public.place_photo_list(:P1)->>'can_add')::boolean, false, 'guest sees no add');

-- Member u3 adds to own place P4 (no image yet → becomes the cover and places.image_url)
set test.uid='00000000-0000-0000-0000-000000000003'; set test.guest='false';
insert into storage.objects(bucket_id,name) values ('place-photos','places/10000000-0000-0000-0000-000000000004/00000000-0000-0000-0000-000000000003/20000000-0000-0000-0000-000000000001.jpg');
select t_is((public.place_photo_add(:P4,'places/10000000-0000-0000-0000-000000000004/00000000-0000-0000-0000-000000000003/20000000-0000-0000-0000-000000000001.jpg')->>'is_cover')::boolean, true, 'first photo becomes the cover');
select t_is((select image_url from public.places where id=:P4) like '%/place-photos/places/10000000-0000-0000-0000-000000000004/%', true, 'places.image_url follows the cover');
select t_is(t_err('insert into storage.objects(bucket_id,name) values (''place-photos'',''places/10000000-0000-0000-0000-000000000004/00000000-0000-0000-0000-000000000002/20000000-0000-0000-0000-000000000002.jpg'')') like '42501%', true, 'no upload into another user folder');
select t_is(t_err('select public.place_photo_add('||quote_literal(:P4)||',''places/10000000-0000-0000-0000-000000000004/00000000-0000-0000-0000-000000000003/29999999-0000-0000-0000-000000000001.jpg'')') like 'P0002:upload_missing%', true, 'add needs the uploaded object');
select t_is(t_err('insert into storage.objects(bucket_id,name) values (''place-photos'',''places/10000000-0000-0000-0000-000000000003/00000000-0000-0000-0000-000000000003/20000000-0000-0000-0000-000000000003.jpg'')') like '42501%', true, 'no upload to an example place');
select t_is(t_err('select count(*) from musubu_photos.photos') like '42501%', true, 'tables are not readable directly');
select t_is(t_err('select public.place_photo_restore((select ''00000000-0000-0000-0000-000000000000''::uuid))') like '42501:not_allowed%', true, 'members cannot restore');

-- Ownership on P1 (author u2 owns the backfilled cover)
select t_is((public.place_photo_list(:P1)->'photos'->0->>'can_remove')::boolean, false, 'u3 cannot remove u2 photo');
select t_is((public.place_photo_list(:P1)->'photos'->0->>'can_request')::boolean, true, 'u3 may request removal');
select t_is(t_err('select public.place_photo_remove((public.place_photo_list('||quote_literal(:P1)||')->''photos''->0->>''id'')::uuid)') like '42501:not_allowed%', true, 'remove of another user photo refused');
select t_is(t_err('select public.place_photo_request_removal((public.place_photo_list('||quote_literal(:P1)||')->''photos''->0->>''id'')::uuid,''x'')') like '23514%', true, 'one-character reason refused');
select t_is(t_err('select public.place_photo_request_removal((public.place_photo_list('||quote_literal(:P1)||')->''photos''->0->>''id'')::uuid,''사진이 다른 장소예요'')'), 'ok', 'request stored');
select t_is(t_err('select public.place_photo_request_removal((public.place_photo_list('||quote_literal(:P1)||')->''photos''->0->>''id'')::uuid,''다시 요청'')') like '23505%', true, 'duplicate pending request refused');
select t_is((public.place_photo_list(:P1)->'photos'->0->>'requested')::boolean, true, 'list shows the pending request');
select t_is(t_err('select public.place_photo_set_cover((public.place_photo_list('||quote_literal(:P1)||')->''photos''->0->>''id'')::uuid)') like '42501:not_allowed%', true, 'only the place author or a moderator sets the cover');
select t_is(t_err('select public.place_photo_review((select ''00000000-0000-0000-0000-000000000000''::uuid),true)') like '42501:not_allowed%', true, 'members cannot review');
select t_is(t_err('select public.place_photo_requests()') like '42501:not_allowed%', true, 'members cannot list requests');

-- Author u2 removes own photo
set test.uid='00000000-0000-0000-0000-000000000002';
insert into storage.objects(bucket_id,name) values ('place-photos','places/10000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000002/20000000-0000-0000-0000-000000000005.jpg');
select public.place_photo_add(:P1,'places/10000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000002/20000000-0000-0000-0000-000000000005.jpg');
select t_is(jsonb_array_length(public.place_photo_list(:P1)->'photos'), 2, 'second photo listed');
select t_is((select image_url from public.places where id=:P1) like '%legacy1.jpg', true, 'adding does not replace an existing cover');
select public.place_photo_set_cover((select id from (select (x->>'id')::uuid id,(x->>'is_cover')::boolean c from jsonb_array_elements(public.place_photo_list(:P1)->'photos') x) y where not c));
select t_is((select image_url from public.places where id=:P1) like '%20000000-0000-0000-0000-000000000005.jpg', true, 'author sets the cover; image_url follows');
select public.place_photo_remove((select (x->>'id')::uuid from jsonb_array_elements(public.place_photo_list(:P1)->'photos') x where (x->>'is_cover')::boolean));
select t_is((select image_url from public.places where id=:P1) like '%legacy1.jpg', true, 'removing the cover promotes the remaining photo');
select t_is(jsonb_array_length(public.place_photo_list(:P1)->'photos'), 1, 'removed photo leaves the list');

-- Moderator u4 approves u3 request on the legacy photo, then restores it
set test.uid='00000000-0000-0000-0000-000000000004';
select t_is(jsonb_array_length(public.place_photo_requests()), 1, 'moderator sees one pending request');
select public.place_photo_review((public.place_photo_requests()->0->>'id')::uuid, true)->>'removed' as removed_id \gset
reset role;
select t_is((select image_url from public.places where id=:P1), null::text, 'approved removal clears the cover');
select t_is((select status from musubu_photos.removal_requests limit 1), 'approved', 'request approved');
select t_is((select count(*) from storage.objects where name like '%legacy1%')::int, 0, 'legacy object was never in storage.objects (no storage delete is issued)');
set role authenticated; set test.uid='00000000-0000-0000-0000-000000000004'; set test.guest='false';
select public.place_photo_restore(:'removed_id') is not null as restored \gset
reset role;
select t_is((select image_url from public.places where id=:P1) like '%legacy1.jpg', true, 'moderator restore brings the cover back');
set role authenticated; set test.uid='00000000-0000-0000-0000-000000000004'; set test.guest='false';
select t_is(t_err('select public.place_photo_remove((public.place_photo_list('||quote_literal(:P2)||')->''photos''->0->>''id'')::uuid)') like '42501:not_allowed%', true, 'protected official photo cannot be removed, even by a moderator');
select t_is(t_err('select public.place_photo_set_cover((public.place_photo_list('||quote_literal(:P2)||')->''photos''->0->>''id'')::uuid)') like '42501:not_allowed%', true, 'official cover is not changed here');

-- Storage objects cannot be changed or deleted by members (no policy)
set test.uid='00000000-0000-0000-0000-000000000003';
delete from storage.objects where name like 'places/%';
update storage.objects set name=name||'x' where name like 'places/%';
reset role;
select t_is((select count(*) from storage.objects where name like 'places/%' and name not like '%x')::int, 2, 'storage delete/update by members has no effect');

-- Limits
update musubu_photos.settings set max_per_place=2;
set role authenticated; set test.uid='00000000-0000-0000-0000-000000000003'; set test.guest='false';
insert into storage.objects(bucket_id,name) values ('place-photos','places/10000000-0000-0000-0000-000000000004/00000000-0000-0000-0000-000000000003/20000000-0000-0000-0000-000000000006.jpg');
select public.place_photo_add(:P4,'places/10000000-0000-0000-0000-000000000004/00000000-0000-0000-0000-000000000003/20000000-0000-0000-0000-000000000006.jpg') is not null as second \gset
select t_is(t_err('insert into storage.objects(bucket_id,name) values (''place-photos'',''places/10000000-0000-0000-0000-000000000004/00000000-0000-0000-0000-000000000003/20000000-0000-0000-0000-000000000007.jpg'')') like '42501%', true, 'per-place limit stops the upload');
reset role;
select t_is((select count(*) from musubu_photos.events where action in ('backfill','add','remove','request','approve','cover','restore'))::int >= 8, true, 'history events recorded');
SQL

# Rollback restores every image_url and removes the feature, keeping history copies.
psql_ -f "$here/PHASE07-PHOTOS-rollback.sql"
psql_ <<'SQL' 2>&1 | grep -E 'NOTICE|ERROR|FAIL' | sed 's/^.*NOTICE:  //'
select t_is((select count(*) from public.places p join musubu_photos_backup.places_image_url b using(id) where p.image_url is distinct from b.image_url)::int, 0, 'rollback: every image_url restored');
select t_is((select count(*) from pg_namespace where nspname='musubu_photos')::int, 0, 'rollback: schema removed');
select t_is((select count(*) from pg_policies where policyname='musubu_place_photo_member_insert')::int, 0, 'rollback: storage policy removed');
select t_is((select count(*) from pg_policies where policyname in ('musubu_place_photo_read','musubu_place_photo_insert'))::int, 2, 'rollback: existing storage policies untouched');
select t_is((select count(*) from musubu_photos_backup.events_at_rollback)::int > 0, true, 'rollback: history kept');
SQL
echo "isolated photo checks finished"
