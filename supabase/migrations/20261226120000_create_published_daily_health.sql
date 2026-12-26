-- Published daily health (#179): weight, sleep, resting heart rate and VO2 max, one row
-- per Local day with at least one of them. See 20261225150000 for how the published
-- schema works, and why the view runs with its owner's rights.
--
-- Adding a column here publishes it. Sleep is its duration only: the times the owner
-- fell asleep and woke stay private.
create view published.daily_health
with (security_barrier = true, security_invoker = false)
as
with weights as (
  -- The Local day of the weigh-in time, as londonDayKey works it out in the app. Where a
  -- day has several weigh-ins the earliest wins, as on the private calendar.
  select distinct on (entries.user_id, local.day)
    entries.user_id, local.day, entries.weight_kg
  from public.weight_entries as entries
  cross join lateral (
    select (entries.recorded_at at time zone 'Europe/London')::date as day
  ) as local
  order by entries.user_id, local.day, entries.recorded_at, entries.id
),
readings as (
  select metrics.user_id, metrics.day, metrics.total_sleep_seconds,
         metrics.resting_heart_rate_bpm, metrics.vo2_max
  from public.daily_health_metrics as metrics
  where metrics.source = 'garmin'
    and num_nonnulls(
      metrics.total_sleep_seconds, metrics.resting_heart_rate_bpm, metrics.vo2_max
    ) > 0
)
select day, weights.weight_kg, readings.total_sleep_seconds,
       readings.resting_heart_rate_bpm, readings.vo2_max
from weights
full join readings using (user_id, day)
join publishing.published_owner as owner using (user_id)
where not exists (
  select 1 from publishing.owner_unpublished_days as hidden
  where hidden.day = coalesce(weights.day, readings.day)
);

comment on view published.daily_health is
  'Public: the published owner''s weight, sleep, resting heart rate and VO2 max per Local day. Readable by anyone.';

revoke all on published.daily_health from public, anon, authenticated;
grant select on published.daily_health to anon;
