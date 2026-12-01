begin;
create table musubu_rewards.account_rollout (
 singleton boolean primary key default true check (singleton),
 google_ready boolean not null default false,
 email_ready boolean not null default false,
 require_link boolean not null default false,
 check (not require_link or google_ready or email_ready)
);
insert into musubu_rewards.account_rollout default values;
revoke all on musubu_rewards.account_rollout from public, anon, authenticated;
alter table musubu_rewards.account_rollout enable row level security;

create function musubu_rewards.account_kind(actor uuid) returns text
language sql stable security definer set search_path='' as $$
 select case
   when exists(select 1 from auth.identities i where i.user_id=u.id and i.provider='google') then 'google'
   when u.email_confirmed_at is not null and exists(select 1 from auth.identities i
      where i.user_id=u.id and i.provider='email' and lower(i.email)=lower(u.email)) then 'email'
   else 'guest' end
 from auth.users u where u.id=actor and not u.is_anonymous;
$$;
revoke all on function musubu_rewards.account_kind(uuid) from public, anon, authenticated;

create function musubu_rewards.account_policy() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('google',google_ready,'email',email_ready,'required',require_link,
   'kind',coalesce(musubu_rewards.account_kind(auth.uid()),'guest'))
 from musubu_rewards.account_rollout where singleton;
$$;
revoke all on function musubu_rewards.account_policy() from public, anon, authenticated;
grant execute on function musubu_rewards.account_policy() to authenticated;
create function public.coupon_account_policy() returns jsonb
language sql stable security invoker set search_path='' as $$
 select musubu_rewards.account_policy();
$$;
revoke all on function public.coupon_account_policy() from public, anon, authenticated;
grant execute on function public.coupon_account_policy() to authenticated;

create or replace function musubu_rewards.redeem(p_reward_id uuid) returns timestamptz
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); redeemed_at timestamptz;
begin
 if actor is null then raise insufficient_privilege; end if;
 if (select require_link from musubu_rewards.account_rollout where singleton)
    and coalesce(musubu_rewards.account_kind(actor),'guest')='guest' then
   raise exception 'verified account required' using errcode='42501';
 end if;
 update public.community_rewards set used=true,used_at=statement_timestamp()
   where id=p_reward_id and owner_user_id=actor and not used
   returning used_at into redeemed_at;
 if not found then raise exception 'reward unavailable' using errcode='42501'; end if;
 return redeemed_at;
end;
$$;
commit;
