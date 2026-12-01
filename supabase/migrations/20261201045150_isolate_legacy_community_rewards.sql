begin;
lock table public.community_rewards in share row exclusive mode;
create table musubu_private.community_rewards_legacy_backup (like public.community_rewards including all);
revoke all on musubu_private.community_rewards_legacy_backup from public, anon, authenticated;
alter table musubu_private.community_rewards_legacy_backup enable row level security;
insert into musubu_private.community_rewards_legacy_backup select * from public.community_rewards;
-- Older clients can keep posting. Their visitor header can no longer mint a coupon.
create or replace function public.issue_community_reward() returns trigger
language plpgsql security invoker set search_path='' as $$ begin return new; end $$;
revoke all privileges on public.community_rewards from public, anon, authenticated;
revoke insert (id,visitor_id,kind,source_id,amount,used,created_at),
       update (id,visitor_id,kind,source_id,amount,used,created_at),
       select (id,visitor_id,kind,source_id,amount,used,created_at),
       references (id,visitor_id,kind,source_id,amount,used,created_at)
on public.community_rewards from public, anon, authenticated;
drop policy reward_read on public.community_rewards;
drop policy reward_trigger_only on public.community_rewards;
drop policy reward_use on public.community_rewards;
commit;
