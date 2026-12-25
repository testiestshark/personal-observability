-- The public site's read path (#163, #177, ADR 0002): a `published` schema of views that
-- `anon` may read, and nothing else. This migration adds the first one, daily steps.
--
-- Two manual steps on hosted, which this migration does not do: expose `published` to the
-- API, and name the published owner. See docs/ARCHITECTURE.md, The public site's read path.

-- Whose rows are published. It sits in a schema of its own that is not exposed to the API
-- and that no API role can use: the views read it as their owner. That is also why it does
-- not follow the ownership pattern in supabase/README.md.
create schema publishing;
revoke all on schema publishing from public, anon, authenticated;

create table publishing.published_owner (
  -- Always true, so the primary key allows one row at most.
  singleton boolean primary key default true,
  user_id uuid not null references auth.users (id) on delete cascade,

  constraint published_owner_one_row check (singleton)
);

alter table publishing.published_owner enable row level security;
revoke all on publishing.published_owner from public, anon, authenticated;

create schema published;
revoke all on schema published from public, anon, authenticated;
grant usage on schema published to anon;

-- Adding a column here publishes it. With no published owner set, the view is empty.
--
-- security_invoker is off on purpose: the view runs with its owner's rights, which is how
-- `anon` reads it with no grant on the table underneath. Supabase's advisor flags this.
-- security_barrier stops a caller's own filter from being run against anyone else's rows.
create view published.daily_steps
with (security_barrier = true, security_invoker = false)
as
select metrics.day, metrics.steps
from public.daily_health_metrics as metrics
join publishing.published_owner as owner on owner.user_id = metrics.user_id
where metrics.source = 'garmin'
  and metrics.steps is not null;

comment on view published.daily_steps is
  'Public: the published owner''s steps per Local day. Readable by anyone.';

revoke all on published.daily_steps from public, anon, authenticated;
grant select on published.daily_steps to anon;
