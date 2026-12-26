-- Published calories (#180): Calories eaten, Calories expended and the Calorie goal per
-- Local day, and whether it is an Untracked food day (CONTEXT.md). See 20261225150000 for
-- how the published schema works, and why the view runs with its owner's rights.
--
-- Adding a column here publishes it. The flag depends on when the Garmin worker last succeeded
-- and when it fetched the day; those times stay private, so only the answer is a column.
create view published.daily_calories
with (security_barrier = true, security_invoker = false)
as
select
  metrics.day,
  metrics.consumed_calories_kcal as calories_eaten_kcal,
  metrics.total_calories_kcal as calories_expended_kcal,
  metrics.calorie_goal_kcal,
  (
    metrics.consumed_calories_kcal is null
    -- The MFP link date. format.test.ts holds the app's MFP_LINK_DATE to it.
    and metrics.day >= date '2026-09-28'
    -- The day has ended. Checked on its own, so a worker with a fast clock cannot flag today.
    and metrics.day < (now() at time zone 'Europe/London')::date
    -- Garmin has other data for the day. The goal is a setting, so it does not count.
    and num_nonnulls(
      metrics.steps, metrics.active_calories_kcal, metrics.total_calories_kcal,
      metrics.total_sleep_seconds, metrics.resting_heart_rate_bpm, metrics.vo2_max
    ) > 0
    -- A Garmin Worker run completed after the day ended, at midnight in London.
    and exists (
      select 1 from public.sync_runs as runs
      where runs.user_id = metrics.user_id
        and runs.source = 'garmin'
        and runs.last_succeeded_at >= (metrics.day + 1)::timestamp at time zone 'Europe/London'
    )
    -- And this day was fetched after it ended. A run re-reads only the last few days, so
    -- after a long outage a later run says nothing about it.
    and metrics.synced_at >= (metrics.day + 1)::timestamp at time zone 'Europe/London'
  ) as untracked_food_day
from public.daily_health_metrics as metrics
join publishing.published_owner as owner on owner.user_id = metrics.user_id
where metrics.source = 'garmin'
  and not exists (
    select 1 from publishing.owner_unpublished_days as hidden
    where hidden.day = metrics.day
  );

comment on view published.daily_calories is
  'Public: the published owner''s calories eaten, expended and goal per Local day, and whether food went untracked. Readable by anyone.';

revoke all on published.daily_calories from public, anon, authenticated;
grant select on published.daily_calories to anon;
