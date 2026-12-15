-- Review only. Do not run against production. Private moderation queue, no public grants.
-- A future trusted publishing service must rebuild a separate public snapshot from
-- approved public stops, reject sensitive text, and verify authorship and withdrawal.
begin;
create table public.course_submissions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  payload jsonb not null check (jsonb_typeof(payload)='object' and octet_length(payload::text)<=16384),
  submitted_at timestamptz not null default now()
);
alter table public.course_submissions enable row level security;
revoke all on public.course_submissions from public,anon,authenticated;
grant insert(payload), select, delete on public.course_submissions to authenticated;
create policy course_self on public.course_submissions for all to authenticated
  using (auth.uid()=owner_id and auth.jwt()->>'is_anonymous'='false')
  with check (auth.uid()=owner_id and auth.jwt()->>'is_anonymous'='false');
rollback;
-- If separately approved in future, export and verify backups before withdrawal.
-- Disable access first with REVOKE ALL ON public.course_submissions FROM authenticated.
-- Retain submissions until retention and deletion are explicitly approved.
