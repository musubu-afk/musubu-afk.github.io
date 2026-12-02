-- Only metering data. Serializing reservations per provider also covers concurrent edge instances.
create schema if not exists musubu_routing;
revoke all on schema musubu_routing from public, anon, authenticated;
create table musubu_routing.reservations (
  provider text not null,
  requested_at timestamptz not null,
  actor uuid
);
create index route_usage_time on musubu_routing.reservations(provider, requested_at);
alter table musubu_routing.reservations enable row level security;
revoke all on musubu_routing.reservations from public, anon, authenticated;
grant usage on schema musubu_routing to service_role;
grant select, insert, update, delete on musubu_routing.reservations to service_role;

create function public.reserve_travel_route(p_provider text, p_actor uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
  daily_limit integer; monthly_limit integer; minute_limit integer;
  clock_time timestamptz; allowed boolean;
begin
  if p_actor is null then return false; end if;
  select limits.d, limits.m, limits.n into daily_limit, monthly_limit, minute_limit
  from (values ('ors',160,2000,12),('fossgis',80,800,8),('odsay',24,450,5),
               ('navitime',32,400,8),('tago',100,900,8)) as limits(name,d,m,n)
  where limits.name=p_provider;
  if not found then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(213842, pg_catalog.hashtext(p_provider));
  clock_time := clock_timestamp();
  delete from musubu_routing.reservations where provider=p_provider and requested_at <= clock_time-interval '31 days';
  update musubu_routing.reservations set actor=null where provider=p_provider and actor is not null and requested_at <= clock_time-interval '24 hours';
  select count(*) < monthly_limit
     and count(*) filter(where requested_at > clock_time-interval '24 hours') < daily_limit
     and count(*) filter(where requested_at > clock_time-interval '1 minute') < minute_limit
     and count(*) filter(where actor=p_actor) < 16
     and count(*) filter(where actor=p_actor and requested_at > clock_time-interval '1 minute') < 3
     and count(*) filter(where actor=p_actor and requested_at > clock_time-interval '4 seconds') = 0
     and (p_provider <> 'fossgis' or count(*) filter(where requested_at > clock_time-interval '3 seconds') = 0)
  into allowed from musubu_routing.reservations where provider=p_provider;
  if allowed then insert into musubu_routing.reservations values(p_provider,clock_time,p_actor); end if;
  return allowed;
end $$;
revoke all on function public.reserve_travel_route(text,uuid) from public, anon, authenticated;
grant execute on function public.reserve_travel_route(text,uuid) to service_role;
