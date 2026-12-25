-- Unpublished days (#178): Local days the owner has hidden from the public site. The
-- private record is untouched, so deleting a row republishes the day.

create table public.unpublished_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),

  primary key (user_id, day)
);

-- No separate user_id index: the primary key (user_id, day) already leads with it.

alter table public.unpublished_days enable row level security;
revoke all on public.unpublished_days from public, anon, authenticated;
grant select, insert, update, delete on public.unpublished_days to authenticated;

create policy "Users can read their own unpublished days"
  on public.unpublished_days for select
  to authenticated
  using (user_id = auth.uid());

create policy "Users can insert their own unpublished days"
  on public.unpublished_days for insert
  to authenticated
  with check (user_id = auth.uid());

create policy "Users can update their own unpublished days"
  on public.unpublished_days for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "Users can delete their own unpublished days"
  on public.unpublished_days for delete
  to authenticated
  using (user_id = auth.uid());

-- The filter every published view uses: the published owner's unpublished days. A view
-- leaves out a record when the day it counts towards is in here (for GitHub, the GitHub
-- day with the same date). scripts/verify-published-views.sql fails if one does not use it.
--
-- A view and not a function: Postgres checks a function inside a view against the
-- caller, so `anon` would need the right to run it. This needs no grant to anyone.
create view publishing.owner_unpublished_days
with (security_barrier = true, security_invoker = false)
as
select hidden.day
from public.unpublished_days as hidden
join publishing.published_owner as owner on owner.user_id = hidden.user_id;

revoke all on publishing.owner_unpublished_days from public, anon, authenticated;

-- As created in 20261225150000, plus the filter. Replacing a view keeps its grants but
-- not its options, so those are repeated.
create or replace view published.daily_steps
with (security_barrier = true, security_invoker = false)
as
select metrics.day, metrics.steps
from public.daily_health_metrics as metrics
join publishing.published_owner as owner on owner.user_id = metrics.user_id
where metrics.source = 'garmin'
  and metrics.steps is not null
  and not exists (
    select 1 from publishing.owner_unpublished_days as hidden
    where hidden.day = metrics.day
  );
