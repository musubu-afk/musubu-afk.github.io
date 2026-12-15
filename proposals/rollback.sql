-- Stop writers and switch off affected flags first. Run matching blocks only.
begin;
-- E
do $$ begin
 if exists(select from pg_attribute where attrelid='public.places'::regclass and attname='visit_details' and not attisdropped) then
  revoke insert(visit_details) on public.places from authenticated;
  revoke select(visit_details) on public.places from anon,authenticated;
 end if;
end $$;
-- D
revoke execute on function musubu_category.shop(text,text,text,bigint),public.edit_shop_category(text,text,text,bigint) from authenticated;
-- C (also stop D)
revoke execute on function musubu_category.directory(),public.approved_shop_directory() from anon,authenticated;
-- B
revoke execute on function musubu_category.edit(uuid,text,text,bigint),public.edit_place_category(uuid,text,text,bigint) from authenticated;
revoke select(category_manual,category_version) on public.places from anon,authenticated;
-- Only after B,C,D are stopped
revoke usage on schema musubu_category from anon,authenticated;
commit;
