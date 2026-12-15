-- A required. First audit direct shops SELECT and verify only reviewed fields.
begin;
do $$
declare r text;
begin
 foreach r in array array['anon','authenticated'] loop
  if has_any_column_privilege(r,'public.shops','update') or has_table_privilege(r,'public.shops','select,insert,delete')
  then raise exception 'audit direct merchant access first'; end if;
 end loop;
end $$;
grant usage on schema musubu_category to anon,authenticated;
grant execute on function musubu_category.directory(),public.approved_shop_directory() to anon,authenticated;
commit;
