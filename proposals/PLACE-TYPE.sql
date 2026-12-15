-- Place type (관광지 / 가맹점) and editor-provided visit details on the wiki edit history.
-- Applied to production fzynbjgkictmlmuxfldl on 2026-12-15 (migration place_edit_type_details), user-approved.
-- place_edits stays append-only: a type change is one more history row for the same place_id, so the place id,
-- photos (musubu_photos.photos.place_id), reviews (place_reviews.place_id) and earlier history are untouched.
-- Rows without place_type are read as 관광지 (spot) by the site. 「가맹점」 here is a label for places rows that are
-- businesses (restaurants, cafes, shops); they are not shops-table voucher partners.
-- details: editor-provided, shown as such, never treated as official visit data nor used for course timing.

create or replace function public.place_edit_details_ok(d jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select d is null or (
    jsonb_typeof(d) = 'object'
    and octet_length(d::text) <= 2000
    and not exists (
      select 1 from jsonb_each(d) e
      where e.key not in ('fee','hours','stay','closed','phone','menu','price','payments')
         or (e.key in ('closed','payments') and (jsonb_typeof(e.value) <> 'array' or jsonb_array_length(e.value) > 8
               or exists (select 1 from jsonb_array_elements(e.value) x where jsonb_typeof(x) <> 'string'
                 or x #>> '{}' not in ('mon','tue','wed','thu','fri','sat','sun','holiday','irregular','cash','card','paypay','ic','qr','other'))))
         or (e.key not in ('closed','payments') and (jsonb_typeof(e.value) <> 'string' or char_length(e.value #>> '{}') > 200))
         or (e.key = 'phone' and (e.value #>> '{}') !~ '^[0-9+() -]{6,20}$')
    )
  )
$$;

alter table public.place_edits
  add column place_type text check (place_type in ('spot','business')),
  add column category text check (category in ('scenery','walk','photo','rest','local','other','meal','dessert','gift','stay')),
  add column details jsonb check (public.place_edit_details_ok(details));
alter table public.place_edits add constraint place_edits_type_category_check check (
  place_type is null or category is null or (place_type = 'business') = (category in ('meal','dessert','gift','stay')));

-- Same append right as the existing columns (edits_append policy unchanged).
grant insert (place_type, category, details) on public.place_edits to anon;
