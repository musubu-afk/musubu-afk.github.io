-- REVIEW ONLY. Requires proposals/category.sql. Do not run in production without approval.
begin;
-- Approval belongs to the merchant listing, not a change request. No existing shop is enrolled.
create table musubu_category.publications(
 shop_id text primary key references public.shops(shop_id) on delete cascade,
 reviewed_name text not null check(btrim(reviewed_name)<>''),
 reviewed_address text not null check(btrim(reviewed_address)<>''),
 reviewed_region text not null references public.tour_regions(id),
 latitude double precision not null check(latitude between -90 and 90),
 longitude double precision not null check(longitude between -180 and 180),
 reviewed_at timestamptz not null default now(),
 approved boolean not null default false
);
alter table musubu_category.publications enable row level security;
revoke all on musubu_category.publications from public,anon,authenticated;

-- Only explicitly reviewed public fields leave this private schema.
create function musubu_category.directory() returns table (
 shop_id text,name text,address text,region text,category text,latitude double precision,
 longitude double precision,business_hours text,phone text,description text,products jsonb,
 external_url text,accommodation_type text,status text,is_demo boolean)
language sql stable security definer set search_path='' as $$
 select s.shop_id,s.name,s.address,s.region,s.category,p.latitude,p.longitude,s.business_hours,
  s.phone,s.description,s.products,s.external_url,s.accommodation_type,'approved'::text,false
 from public.shops s join musubu_category.publications p on p.shop_id=s.shop_id
 join public.tour_regions r on r.id=s.region
 where p.approved and s.name<>'시험용' and not s.is_demo and s.name=p.reviewed_name and s.address=p.reviewed_address
 and s.region=p.reviewed_region
 and p.latitude between (r.bounds->0->>0)::float8 and (r.bounds->1->>0)::float8
 and p.longitude between (r.bounds->0->>1)::float8 and (r.bounds->1->>1)::float8
 order by s.shop_id
$$;
revoke all on function musubu_category.directory() from public,anon,authenticated;
grant usage on schema musubu_category to anon;
grant execute on function musubu_category.directory() to anon,authenticated;
create function public.approved_shop_directory() returns setof jsonb
language sql stable security invoker set search_path='' as $$
 select to_jsonb(d) from musubu_category.directory() d
$$;
revoke all on function public.approved_shop_directory() from public,anon,authenticated;
grant execute on function public.approved_shop_directory() to anon,authenticated;
-- Staff only. Resident merchants continue to use places.
create function musubu_category.shop(pid text, expected text, replacement text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
 if not exists (select 1 from musubu_category.editors e join auth.users u on u.id=e.user_id
    where e.user_id=auth.uid() and u.is_anonymous is false) then return false; end if;
 if replacement is not null and replacement not in ('meal','dessert','gift','stay') then return false; end if;
 perform 1 from public.shops s join musubu_category.publications p on p.shop_id=s.shop_id
 where s.shop_id=pid and s.category=expected and s.is_demo is false and p.approved
 and s.name=p.reviewed_name and s.address=p.reviewed_address and s.region=p.reviewed_region
 and exists(select 1 from musubu_category.directory() d where d.shop_id=pid)
 for update of s,p;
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
