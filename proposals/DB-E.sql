-- A required. No merchant or category grants required. Re-enable using grants only.
begin;
alter table public.places add column visit_details jsonb check (
 visit_details is null or (jsonb_typeof(visit_details)='object'
 and visit_details - array['hours','closed','fee','website','phone','parking']::text[]='{}'::jsonb
 and not jsonb_path_exists(visit_details,'strict $.* ? (@.type() != "string")')
 and greatest(length(visit_details->>'hours'),length(visit_details->>'closed'),length(visit_details->>'fee'),
 length(visit_details->>'website'),length(visit_details->>'phone'),length(visit_details->>'parking'))<=200));
grant insert(visit_details) on public.places to authenticated;
grant select(visit_details) on public.places to anon,authenticated;
commit;
