-- Published runs (#181): each run's stats and run weather, and its laps. See
-- 20261225150000 for how the published schema works, and why the views run with their
-- owner's rights.
--
-- Adding a column here publishes it. Two columns are left out on purpose:
--   * activity_name: Garmin names an outdoor run after the town it started in, and no
--     location of any kind is published.
--   * external_id: it identifies the activity on Garmin Connect.
--
-- A run is a Garmin activity of any running type (running, treadmill_running,
-- trail_running). Walks and other activities are not published.
create view published.runs
with (security_barrier = true, security_invoker = false)
as
select
  activity.id,
  activity.activity_type,
  activity.local_day,
  activity.started_at,
  activity.duration_seconds,
  activity.moving_duration_seconds,
  activity.elapsed_duration_seconds,
  activity.distance_meters,
  activity.calories_kcal,
  activity.average_heart_rate_bpm,
  activity.maximum_heart_rate_bpm,
  activity.elevation_gain_meters,
  activity.elevation_loss_meters,
  activity.average_speed_mps,
  activity.maximum_speed_mps,
  activity.average_cadence_spm,
  activity.maximum_cadence_spm,
  activity.average_power_watts,
  activity.maximum_power_watts,
  activity.normalized_power_watts,
  activity.aerobic_training_effect,
  activity.anaerobic_training_effect,
  -- All null for a run with no run weather: indoors, or not in the archive yet.
  weather.temperature_c,
  weather.apparent_temperature_c,
  weather.relative_humidity_percent,
  weather.wind_speed_mph,
  weather.precipitation_mm
from public.fitness_activities as activity
join publishing.published_owner as owner on owner.user_id = activity.user_id
left join weather.run_weather as weather
  on weather.fitness_activity_id = activity.id
  and weather.user_id = activity.user_id
where activity.source = 'garmin'
  and activity.activity_type like '%running%'
  and not exists (
    select 1 from publishing.owner_unpublished_days as hidden
    where hidden.day = activity.local_day
  );

comment on view published.runs is
  'Public: the published owner''s runs, with stats and run weather. Readable by anyone.';

create view published.run_laps
with (security_barrier = true, security_invoker = false)
as
select
  laps.fitness_activity_id as run_id,
  laps.position,
  laps.distance_meters,
  laps.duration_seconds,
  laps.average_heart_rate_bpm,
  laps.elevation_gain_meters,
  laps.elevation_loss_meters
from public.fitness_activity_laps as laps
join public.fitness_activities as activity
  on activity.id = laps.fitness_activity_id
  and activity.user_id = laps.user_id
join publishing.published_owner as owner on owner.user_id = activity.user_id
where activity.source = 'garmin'
  and activity.activity_type like '%running%'
  and not exists (
    select 1 from publishing.owner_unpublished_days as hidden
    where hidden.day = activity.local_day
  );

comment on view published.run_laps is
  'Public: the laps of the runs in published.runs. Readable by anyone.';

revoke all on published.runs, published.run_laps from public, anon, authenticated;
grant select on published.runs, published.run_laps to anon;
