-- Rollback for PLACE-TYPE.sql. Keeps a copy of the new columns before dropping them.
create schema if not exists musubu_place_type_backup;
create table if not exists musubu_place_type_backup.place_edits_type_at_rollback as
  select id, place_id, place_type, category, details, now() as copied_at from public.place_edits
  where place_type is not null or category is not null or details is not null;
revoke insert (place_type, category, details) on public.place_edits from anon;
alter table public.place_edits drop constraint if exists place_edits_type_category_check;
alter table public.place_edits drop column if exists details, drop column if exists category, drop column if exists place_type;
drop function if exists public.place_edit_details_ok(jsonb);
