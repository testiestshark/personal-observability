-- Macros published, and Calories eaten from the phone (#240). The switch-over day is the
-- earliest day the phone has delivered. From then on Calories eaten and Macros are the
-- phone's, Garmin's figure for food is ignored, and an Untracked food day (CONTEXT.md) is an
-- ended day the phone sent nothing for. Earlier days are as 20261226150000 made them.
--
-- Adding a column here publishes it. New ones go last: `create or replace` allows no other
-- place, and it keeps the grants.
create or replace view published.daily_calories
with (security_barrier = true, security_invoker = false)
as
with switch_over as (
  -- Unpublished days count, so that hiding the first day does not move the switch-over.
  -- The day is null until the phone has delivered one, and then every day is an earlier one.
  select
    owner.user_id,
    (
      select min(nutrition.day) from public.daily_nutrition as nutrition
      where nutrition.user_id = owner.user_id
    ) as day,
    (now() at time zone 'Europe/London')::date as today
  from publishing.published_owner as owner
),
days as (
  select metrics.day
  from public.daily_health_metrics as metrics
  join switch_over on switch_over.user_id = metrics.user_id
  where metrics.source = 'garmin'
  union
  select nutrition.day
  from public.daily_nutrition as nutrition
  join switch_over on switch_over.user_id = nutrition.user_id
  union
  -- Every ended day since the switch-over, because one with no row anywhere is untracked too.
  select switch_over.day + ago
  from switch_over
  cross join generate_series(0, switch_over.today - 1 - switch_over.day) as ago
)
select
  days.day,
  case
    when days.day >= switch_over.day then nutrition.calories_kcal
    else metrics.consumed_calories_kcal
  end as calories_eaten_kcal,
  metrics.total_calories_kcal as calories_expended_kcal,
  metrics.calorie_goal_kcal,
  case
    when days.day >= switch_over.day then
      nutrition.day is null and days.day < switch_over.today
    else (
      metrics.consumed_calories_kcal is null
      -- The MFP link date. format.test.ts holds the app's MFP_LINK_DATE to it.
      and metrics.day >= date '2026-09-28'
      -- The day has ended. Checked on its own, so a worker with a fast clock cannot flag today.
      and metrics.day < switch_over.today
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
    )
  end as untracked_food_day,
  nutrition.protein_g as protein_eaten_g,
  nutrition.carbohydrates_g as carbohydrates_eaten_g,
  nutrition.fat_g as fat_eaten_g
from switch_over
cross join days
left join public.daily_health_metrics as metrics
  on metrics.user_id = switch_over.user_id
  and metrics.day = days.day
  and metrics.source = 'garmin'
left join public.daily_nutrition as nutrition
  on nutrition.user_id = switch_over.user_id
  and nutrition.day = days.day
where not exists (
  select 1 from publishing.owner_unpublished_days as hidden
  where hidden.day = days.day
);

comment on view published.daily_calories is
  'Public: the published owner''s calories eaten, expended and goal and macros eaten per Local day, and whether food went untracked. Readable by anyone.';

revoke all on published.daily_calories from public, anon, authenticated;
grant select on published.daily_calories to anon;
