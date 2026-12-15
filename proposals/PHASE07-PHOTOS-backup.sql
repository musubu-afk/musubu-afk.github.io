-- PHASE 07-A §9 — run BEFORE proposals/PHASE07-PHOTOS.sql. Read-only for existing data: it only copies.
-- Keeps every place's current image_url and the current storage policies so the rollback can restore them.
begin;
create schema if not exists musubu_photos_backup;
revoke all on schema musubu_photos_backup from public, anon, authenticated;
create table musubu_photos_backup.places_image_url as
  select id, image_url, now() as saved_at from public.places;
create table musubu_photos_backup.storage_policies as
  select policyname, cmd, roles, qual, with_check, now() as saved_at
  from pg_policies where schemaname='storage' and tablename='objects';
alter table musubu_photos_backup.places_image_url enable row level security;
alter table musubu_photos_backup.storage_policies enable row level security;
commit;
-- Check: select count(*) from musubu_photos_backup.places_image_url;  -- equals select count(*) from public.places
