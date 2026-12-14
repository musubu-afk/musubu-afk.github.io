-- Review only. No production application or grants to individual editors.
begin;
alter table public.places add column category_manual boolean not null default false;
grant select(category_manual) on public.places to anon;
create schema musubu_category;
revoke all on schema musubu_category from public, anon, authenticated;
grant usage on schema musubu_category to authenticated;
create table musubu_category.editors(user_id uuid primary key references auth.users(id) on delete cascade);
alter table musubu_category.editors enable row level security;
revoke all on musubu_category.editors from public, anon, authenticated;

-- No generic UPDATE policy or author ID exposure. Only the owner or an explicitly
-- provisioned non-guest official editor may write, with a stale-value check.
create function musubu_category.edit(pid uuid, expected text, replacement text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
 if actor is null or expected is null then return false; end if;
 if replacement is not null and replacement not in
 ('scenery','walk','photo','rest','local','other','meal','dessert','gift','stay')
 then return false; end if;
 perform 1 from public.places p where p.id=pid and p.category=expected
   and p.status='approved' and p.is_example is false and
   ((p.kind='resident' and p.author_id=actor and p.story_key is null) or
    (p.kind='official' and exists (
       select 1 from musubu_category.editors e join auth.users u on u.id=e.user_id
       where e.user_id=actor and u.is_anonymous is false))) for update;
 if not found then return false; end if;
 if replacement is not null then
  update public.places set category=replacement, category_manual=true where id=pid;
 end if;
 return true;
end; $$;
revoke all on function musubu_category.edit(uuid,text,text) from public, anon, authenticated;
grant execute on function musubu_category.edit(uuid,text,text) to authenticated;
create function public.edit_place_category(pid uuid, expected text, replacement text default null)
returns boolean language sql security invoker set search_path = '' as $$
 select musubu_category.edit(pid,expected,replacement)
$$;
revoke all on function public.edit_place_category(uuid,text,text) from public, anon, authenticated;
grant execute on function public.edit_place_category(uuid,text,text) to authenticated;
commit;
