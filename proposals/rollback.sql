-- Review only. Disable all related flags, stop writers and back up both tables and
-- the editor list first. Preserve submitted facts and edits in place.
begin;
revoke execute on function public.edit_place_category(uuid,text,text) from authenticated;
revoke execute on function musubu_category.edit(uuid,text,text) from authenticated;
do $$
begin
 if to_regprocedure('public.edit_shop_category(text,text,text)') is not null then
  revoke execute on function public.edit_shop_category(text,text,text) from authenticated;
  revoke execute on function musubu_category.shop(text,text,text) from authenticated;
  revoke execute on function public.approved_shop_directory() from anon,authenticated;
  revoke execute on function musubu_category.directory() from anon,authenticated;
  revoke usage on schema musubu_category from anon;
  revoke insert(visit_details) on public.places from authenticated;
  revoke select(visit_details) on public.places from authenticated,anon;
 end if;
end $$;
revoke usage on schema musubu_category from authenticated;
commit;
