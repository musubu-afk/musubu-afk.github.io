-- PHASE 07-A §9 — undo proposals/PHASE07-PHOTOS.sql. Keeps the photo history in musubu_photos_backup before dropping.
-- Storage objects are never deleted here (no object was deleted by the feature either: removal is a soft delete).
begin;
create table musubu_photos_backup.photos_at_rollback as select *, now() as saved_at from musubu_photos.photos;
create table musubu_photos_backup.requests_at_rollback as select *, now() as saved_at from musubu_photos.removal_requests;
create table musubu_photos_backup.events_at_rollback as select *, now() as saved_at from musubu_photos.events;
alter table musubu_photos_backup.photos_at_rollback enable row level security;
alter table musubu_photos_backup.requests_at_rollback enable row level security;
alter table musubu_photos_backup.events_at_rollback enable row level security;
-- Put back the cover each place had before the feature (only where it changed).
update public.places p set image_url=b.image_url
  from musubu_photos_backup.places_image_url b
  where b.id=p.id and p.image_url is distinct from b.image_url;
drop policy if exists musubu_place_photo_member_insert on storage.objects;
drop function if exists public.place_photo_list(uuid), public.place_photo_add(uuid,text), public.place_photo_remove(uuid),
  public.place_photo_request_removal(uuid,text), public.place_photo_review(uuid,boolean), public.place_photo_set_cover(uuid),
  public.place_photo_restore(uuid), public.place_photo_requests();
drop schema musubu_photos cascade;
commit;
