-- PHASE 07-A §9 — undo proposals/PHASE07-PHOTOS.sql. Keeps the photo history in musubu_photos_backup before dropping.
-- image_url is put back ONLY for places whose current value is still exactly what this feature last wrote
-- (musubu_photos.cover_writes). A place whose photo was changed later by anything else is left as it is and listed in
-- musubu_photos_backup.rollback_skipped. Storage files are never deleted here.
begin;
create table musubu_photos_backup.photos_at_rollback as select *, now() as saved_at from musubu_photos.photos;
create table musubu_photos_backup.requests_at_rollback as select *, now() as saved_at from musubu_photos.removal_requests;
create table musubu_photos_backup.events_at_rollback as select *, now() as saved_at from musubu_photos.events;
create table musubu_photos_backup.cover_writes_at_rollback as select *, now() as saved_at from musubu_photos.cover_writes;
create table musubu_photos_backup.rollback_skipped as
  select p.id as place_id, p.image_url as current_image_url, w.written as feature_wrote, b.image_url as before_feature, now() as saved_at
  from public.places p join musubu_photos.cover_writes w on w.place_id=p.id join musubu_photos_backup.places_image_url b on b.id=p.id
  where p.image_url is distinct from w.written and w.written is distinct from b.image_url;
alter table musubu_photos_backup.photos_at_rollback enable row level security;
alter table musubu_photos_backup.requests_at_rollback enable row level security;
alter table musubu_photos_backup.events_at_rollback enable row level security;
alter table musubu_photos_backup.cover_writes_at_rollback enable row level security;
alter table musubu_photos_backup.rollback_skipped enable row level security;
-- Put back the cover each place had before the feature, only where the feature's own value is still there.
update public.places p set image_url=b.image_url
  from musubu_photos.cover_writes w, musubu_photos_backup.places_image_url b
  where w.place_id=p.id and b.id=p.id
    and p.image_url is not distinct from w.written
    and p.image_url is distinct from b.image_url;
drop policy if exists musubu_place_photo_member_insert on storage.objects;
drop function if exists public.place_photo_list(uuid), public.place_photo_add(uuid,text), public.place_photo_remove(uuid),
  public.place_photo_request_removal(uuid,text), public.place_photo_review(uuid,boolean), public.place_photo_set_cover(uuid),
  public.place_photo_restore(uuid), public.place_photo_requests();
drop schema musubu_photos cascade;
commit;
-- Check: select * from musubu_photos_backup.rollback_skipped;   -- places left untouched on purpose
