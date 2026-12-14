-- REVIEW ONLY. Requires proposals/category.sql. Do not run in production without approval.
begin;
-- shops has no verified owner column. Staff only. Resident merchants use places.
create function musubu_category.shop(pid text, expected text, replacement text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
 if not exists (select 1 from musubu_category.editors e join auth.users u on u.id=e.user_id
    where e.user_id=auth.uid() and u.is_anonymous is false) then return false; end if;
 if replacement is not null and replacement not in ('meal','dessert','gift','stay') then return false; end if;
 perform 1 from public.shops s where s.shop_id=pid and s.category=expected and s.is_demo is false for update;
 if not found then return false; end if;
 if replacement is not null then
  update public.shops set category=replacement where shop_id=pid;
 end if;
 return true;
end; $$;
revoke all on function musubu_category.shop(text,text,text) from public,anon,authenticated;
grant execute on function musubu_category.shop(text,text,text) to authenticated;
create function public.edit_shop_category(pid text,expected text,replacement text default null)
returns boolean language sql security invoker set search_path = '' as $$
 select musubu_category.shop(pid,expected,replacement)
$$;
revoke all on function public.edit_shop_category(text,text,text) from public,anon,authenticated;
grant execute on function public.edit_shop_category(text,text,text) to authenticated;

-- Unverified submissions remain separate from official visit profiles.
create function public.valid_visit_details(details jsonb) returns boolean
language sql immutable strict set search_path = '' as $$
 select case when jsonb_typeof(details)<>'object' then false else not exists (
  select 1 from jsonb_each(details) where key not in ('hours','closed','fee','website','phone','parking')
    or jsonb_typeof(value)<>'string' or char_length(value #>> '{}')>200
 ) end
$$;
alter table public.places add column visit_details jsonb check (public.valid_visit_details(visit_details));
grant insert(visit_details) on public.places to authenticated;
grant select(visit_details) on public.places to anon,authenticated;
grant select(category_manual) on public.places to authenticated;
commit;
