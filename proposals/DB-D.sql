-- A and C required.
begin;
do $$ begin
 if not has_function_privilege('authenticated','public.approved_shop_directory()','execute') then raise exception 'install C first'; end if;
end $$;
grant execute on function musubu_category.shop(text,text,text,bigint),public.edit_shop_category(text,text,text,bigint) to authenticated;
commit;
