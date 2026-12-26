-- Published workouts (#182): the owner's Hevy workouts, their exercises and their sets.
-- See 20261225150000 for how the published schema works, and why the views run with
-- their owner's rights.
--
-- Adding a column here publishes it. The titles and notes are free text the owner typed
-- in Hevy, and are published on purpose (#163). Hevy's workout and
-- exercise template ids stay private; superset_id only groups a workout's exercises.
--
-- All three views decide what is published from the workout, so an exercise or a set is
-- public exactly when its workout is. Each repeats the filter rather than reading
-- published.workouts, because scripts/verify-published-views.sql checks for it per view.
create view published.workouts
with (security_barrier = true, security_invoker = false)
as
select activities.id, activities.local_day as day, activities.activity_name as name,
       activities.started_at, activities.duration_seconds, activities.active_sets,
       activities.total_reps, activities.total_volume_kg
from public.fitness_activities as activities
join publishing.published_owner as owner on owner.user_id = activities.user_id
where activities.source = 'hevy'
  and not exists (
    select 1 from publishing.owner_unpublished_days as hidden
    where hidden.day = activities.local_day
  );

create view published.workout_exercises
with (security_barrier = true, security_invoker = false)
as
select exercises.id, exercises.fitness_activity_id as workout_id, exercises.position,
       exercises.title, exercises.notes, exercises.superset_id
from public.fitness_exercises as exercises
join public.fitness_activities as activities on activities.id = exercises.fitness_activity_id
join publishing.published_owner as owner on owner.user_id = activities.user_id
where activities.source = 'hevy'
  and not exists (
    select 1 from publishing.owner_unpublished_days as hidden
    where hidden.day = activities.local_day
  );

create view published.workout_sets
with (security_barrier = true, security_invoker = false)
as
select sets.id, sets.fitness_exercise_id as exercise_id, sets.position, sets.type,
       sets.weight_kg, sets.reps, sets.rpe, sets.distance_meters, sets.duration_seconds,
       sets.custom_metric
from public.fitness_sets as sets
join public.fitness_exercises as exercises on exercises.id = sets.fitness_exercise_id
join public.fitness_activities as activities on activities.id = exercises.fitness_activity_id
join publishing.published_owner as owner on owner.user_id = activities.user_id
where activities.source = 'hevy'
  and not exists (
    select 1 from publishing.owner_unpublished_days as hidden
    where hidden.day = activities.local_day
  );

comment on view published.workouts is
  'Public: the published owner''s Hevy workouts. Readable by anyone.';
comment on view published.workout_exercises is
  'Public: the exercises of published.workouts, with the owner''s notes. Readable by anyone.';
comment on view published.workout_sets is
  'Public: the sets of published.workout_exercises. Readable by anyone.';

revoke all on published.workouts, published.workout_exercises, published.workout_sets
  from public, anon, authenticated;
grant select on published.workouts, published.workout_exercises, published.workout_sets
  to anon;
