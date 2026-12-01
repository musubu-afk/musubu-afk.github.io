begin;

create schema musubu_rewards;
revoke all on schema musubu_rewards from public, anon, authenticated;
grant usage on schema musubu_rewards to authenticated;

alter table public.community_rewards
  alter column visitor_id drop not null,
  alter column visitor_id drop default,
  add column owner_user_id uuid references auth.users(id) on delete set null,
  add column used_at timestamptz,
  add constraint community_reward_once_per_owner unique (owner_user_id,kind),
  add constraint community_reward_has_server_use_date
    check (owner_user_id is null or used = (used_at is not null));

create policy community_rewards_read_own on public.community_rewards
  for select to authenticated using (owner_user_id = (select auth.uid()));
grant select(id,kind,amount,used,created_at,used_at) on public.community_rewards to authenticated;

-- The trigger fires in the same transaction as the authorized participation insert.
create function musubu_rewards.issue() returns trigger
language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then return new; end if;
  if tg_table_name = 'places' then
    if new.author_id is distinct from actor then return new; end if;
    insert into public.community_rewards (owner_user_id,kind,source_id)
    values (actor,'place',new.id)
    on conflict (owner_user_id,kind) do nothing;
  elsif tg_table_name = 'place_reviews' then
    if not exists (select 1 from public.places p where p.id = new.place_id
      and p.status = 'approved' and not p.is_example
      and p.category not in ('meal','dessert','gift','stay')) then
      return new;
    end if;
    insert into public.community_rewards (owner_user_id,kind,source_id)
    values (actor,'review',new.id)
    on conflict (owner_user_id,kind) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function musubu_rewards.issue() from public, anon, authenticated;

drop trigger reward_new_place on public.places;
drop trigger reward_new_place_review on public.place_reviews;
create trigger reward_new_place after insert on public.places for each row execute function musubu_rewards.issue();
create trigger reward_new_place_review after insert on public.place_reviews for each row execute function musubu_rewards.issue();

create function musubu_rewards.redeem(p_reward_id uuid) returns timestamptz
language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid(); redeemed_at timestamptz;
begin
  if actor is null then raise insufficient_privilege; end if;
  update public.community_rewards
    set used=true,used_at=statement_timestamp()
    where id=p_reward_id and owner_user_id=actor and not used
    returning used_at into redeemed_at;
  if not found then
    raise exception 'reward unavailable' using errcode='42501';
  end if;
  return redeemed_at;
end;
$$;
revoke all on function musubu_rewards.redeem(uuid) from public, anon, authenticated;
grant execute on function musubu_rewards.redeem(uuid) to authenticated;

create function public.redeem_community_reward(p_reward_id uuid) returns timestamptz
language sql security invoker set search_path='' as $$
  select musubu_rewards.redeem(p_reward_id);
$$;
revoke all on function public.redeem_community_reward(uuid) from public, anon, authenticated;
grant execute on function public.redeem_community_reward(uuid) to authenticated;

-- Keep the public read client and existing upload slots. For signed-in submissions,
-- assign the place author from the JWT before enforcing the existing limits.
create or replace function musubu_private.check_place_submission() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  source_path text;
  browser_folder text := nullif(current_setting('request.headers',true)::jsonb->>'x-musubu-visitor','');
  prefix constant text := 'https://fzynbjgkictmlmuxfldl.supabase.co/storage/v1/object/public/place-photos/';
begin
  if current_setting('role',true) = 'authenticated' then
    new.author_id := auth.uid();
    if new.author_id is null then raise insufficient_privilege; end if;
  elsif current_setting('role',true) <> 'anon' then
    return new;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.author_id::text,42));
  if (select count(*) from public.places p where p.author_id=new.author_id
      and p.created_at>now()-interval '1 hour' and p.id<>new.id) >= 5 then
    raise exception 'musubu_registration_limit';
  end if;
  if new.image_url is not null then
    source_path := substr(new.image_url,length(prefix)+1);
    if left(new.image_url,length(prefix))<>prefix
       or split_part(source_path,'/',1) is distinct from browser_folder
       or source_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.]jpg$'
       or not exists (select 1 from storage.objects o where o.bucket_id='place-photos'
                      and o.name=source_path and o.metadata->>'mimetype'='image/jpeg'
                      and (o.metadata->>'size')::bigint between 1 and 1048576) then
      raise exception 'musubu_invalid_place_photo';
    end if;
  end if;
  return new;
end;
$$;

grant select(id,status) on public.places to authenticated;
grant select(id,bounds) on public.tour_regions to authenticated;
grant insert(id,region,latitude,longitude,name,category,reason,tip,language,address,address_original,pin_color,image_url)
  on public.places to authenticated;
create policy authenticated_places_read_approved on public.places
  for select to authenticated using (status='approved');
create policy authenticated_places_insert on public.places for insert to authenticated with check (
  author_id=(select auth.uid()) and status='approved' and kind='resident' and story_key is null and not is_example
  and exists (select 1 from public.tour_regions r where r.id=places.region
    and places.latitude between (r.bounds->0->>0)::float8 and (r.bounds->1->>0)::float8
    and places.longitude between (r.bounds->0->>1)::float8 and (r.bounds->1->>1)::float8));

grant insert(id,place_id,rating,review_text,language,photo_paths) on public.place_reviews to authenticated;
grant select(id,place_id) on public.place_reviews to authenticated;
create policy authenticated_place_reviews_insert on public.place_reviews for insert to authenticated with check (
  (select auth.uid()) is not null and status='approved'
  and exists (select 1 from public.places p where p.id=place_id and p.status='approved'));
create policy authenticated_place_reviews_read on public.place_reviews for select to authenticated using (
  status='approved' and exists (select 1 from public.places p where p.id=place_id and p.status='approved'));

grant insert(shop_id,rating,review_text,request_id,photo_paths) on public.reviews to authenticated;
grant select(id,shop_id,rating,review_text,created_at) on public.reviews to authenticated;
create policy authenticated_shop_reviews_insert on public.reviews for insert to authenticated with check (
  (select auth.uid()) is not null and rating between 1 and 5 and char_length(btrim(review_text)) between 2 and 500);
create policy authenticated_shop_reviews_read on public.reviews for select to authenticated using (true);

-- Pre-existing signed review credentials remain valid only for pre-account reviews.
alter table musubu_media.review_owners
  add column owner_user_id uuid references auth.users(id) on delete set null;
create index review_owners_by_account on musubu_media.review_owners(owner_user_id)
  where owner_user_id is not null;
create or replace function musubu_media.track_owner() returns trigger
language plpgsql security definer set search_path='' as $$
declare legacy_principal text; actor uuid := auth.uid();
begin
  if tg_op='DELETE' then
    delete from musubu_media.review_owners where kind=tg_table_name and review_id=old.id;
    return old;
  end if;
  if actor is null then legacy_principal:=musubu_media.principal(); end if;
  if actor is not null or legacy_principal is not null then
    insert into musubu_media.review_owners(kind,review_id,principal,owner_user_id)
      values(tg_table_name,new.id,coalesce(legacy_principal,''),actor);
  end if;
  return new;
end;
$$;
create or replace function public.my_review_ids() returns table(kind text,review_id uuid)
language sql stable security definer set search_path='' as $$
  select o.kind,o.review_id from musubu_media.review_owners o
    where o.owner_user_id=(select auth.uid())
       or (o.owner_user_id is null and o.principal=(select musubu_media.principal()));
$$;
grant execute on function public.my_review_ids(),
  public.revise_visitor_review(text,uuid,text,integer,text[],text,integer,text[],text) to authenticated;

commit;
