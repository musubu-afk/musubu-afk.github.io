-- A required. No merchant dependency.
begin;
grant usage on schema musubu_category to authenticated;
grant select(category_manual,category_version) on public.places to anon,authenticated;
grant execute on function musubu_category.edit(uuid,text,text,bigint),public.edit_place_category(uuid,text,text,bigint) to authenticated;
commit;
