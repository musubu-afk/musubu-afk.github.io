-- Applied to production on 2026-12-07 (recorded version 20261207111517).
-- NAVITIME (RapidAPI BASIC, 500 requests per month from the purchase date, hard limit) for Fukuoka rail transit.
-- Approved limits (2026-12-07): 400 per rolling 31 days, 32 per 24 h, 8 per minute, 1 per second overall,
-- 6 per visitor (anonymous auth user) per 24 h. A rolling 31-day window covers any billing month.
-- Changes against the production definition of 2026-12-07, NAVITIME only:
--   + navitime: at most 6 per visitor per 24 h
--   + navitime: at most 1 per second across all visitors (before: 1 per second per visitor only)
--   + public.navitime_visitor_searches(uuid): read-only count used by the Edge Function to word the refusal.
-- ORS, Google, TAGO, Geoapify (geocode), FOSSGIS and ODsay limits, the advisory locks and the grants are unchanged.
create or replace function public.reserve_travel_route(p_provider text, p_actor uuid)
 returns boolean
 language plpgsql
 security invoker
 set search_path to ''
as $function$
declare
  daily_limit integer; monthly_limit integer; minute_limit integer;
  clock_time timestamptz; allowed boolean;
begin
  if p_actor is null then return false; end if;
  select limits.d, limits.m, limits.n into daily_limit, monthly_limit, minute_limit
  from (values ('ors',200,2000,24),('google',100,1000,20),('geocode',60,600,5),('fossgis',80,800,8),('odsay',24,450,5),
               ('navitime',32,400,8),('tago',300,3000,20)) as limits(name,d,m,n)
  where limits.name=p_provider;
  if not found then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(213843, pg_catalog.hashtext(p_actor::text));
  perform pg_catalog.pg_advisory_xact_lock(213842, pg_catalog.hashtext(p_provider));
  clock_time := clock_timestamp();
  delete from musubu_routing.reservations where provider=p_provider and requested_at <= clock_time-interval '31 days';
  update musubu_routing.reservations set actor=null where provider=p_provider and actor is not null and requested_at <= clock_time-interval '24 hours';
  select count(*) < monthly_limit
     and count(*) filter(where requested_at > clock_time-interval '24 hours') < daily_limit
     and count(*) filter(where requested_at > clock_time-interval '1 minute') < minute_limit
     and (p_provider not in ('ors','google','fossgis') or (select count(*) from musubu_routing.reservations r where r.actor=p_actor and r.provider in ('ors','google','fossgis') and r.requested_at>clock_time-interval '24 hours')<50)
     and (p_provider <> 'navitime' or count(*) filter(where actor=p_actor and requested_at > clock_time-interval '24 hours') < 6)
     and count(*) filter(where actor=p_actor and requested_at > clock_time-interval '1 minute') < 8
     and (p_provider='tago' or count(*) filter(where actor=p_actor and requested_at > clock_time-interval '1 second') = 0)
     and (p_provider <> 'fossgis' or count(*) filter(where requested_at > clock_time-interval '3 seconds') = 0)
     and (p_provider <> 'navitime' or count(*) filter(where requested_at > clock_time-interval '1 second') = 0)
  into allowed from musubu_routing.reservations where provider=p_provider;
  if allowed then insert into musubu_routing.reservations values(p_provider,clock_time,p_actor); end if;
  return allowed;
end $function$;
revoke all on function public.reserve_travel_route(text,uuid) from public, anon, authenticated;
grant execute on function public.reserve_travel_route(text,uuid) to service_role;

create or replace function public.navitime_visitor_searches(p_actor uuid)
 returns integer
 language sql
 stable
 security invoker
 set search_path to ''
as $function$
  select count(*)::integer from musubu_routing.reservations
  where provider='navitime' and actor=p_actor and requested_at > pg_catalog.clock_timestamp()-interval '24 hours';
$function$;
revoke all on function public.navitime_visitor_searches(uuid) from public, anon, authenticated;
grant execute on function public.navitime_visitor_searches(uuid) to service_role;
