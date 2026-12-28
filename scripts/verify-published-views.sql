\set ON_ERROR_STOP on

-- Verifies the public site's read path (#177, #178, #179, #180, #181, #182, #183, #222, #223, #226, #240, ADR 0002): `anon` can read the views
-- in `published` and nothing else, and they show only the published owner's rows, minus
-- the owner's unpublished days, which reading alone ignores.
-- Run against a Supabase database, local or hosted:
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f scripts/verify-published-views.sql
-- For hosted, see docs/ARCHITECTURE.md, Roles and ownership policy.
-- It creates its own two users and rolls everything back, so it leaves nothing behind.

begin;

-- Grants. Schemas Supabase manages are skipped: their grants are not ours to set. Any
-- other schema is checked, so one added later is covered without editing this.
do $$
declare
  problems text;
begin
  with our_schemas as (
    select oid, nspname
    from pg_namespace
    where nspname !~ '^pg_'
      and nspname not in (
        'information_schema', 'auth', 'extensions', 'graphql', 'graphql_public', 'net',
        'pgbouncer', 'realtime', '_realtime', 'storage', 'supabase_functions',
        'supabase_migrations', 'vault', 'cron'
      )
  ),
  relations as (
    select c.oid, c.relkind, c.reloptions, s.nspname,
           format('%I.%I', s.nspname, c.relname) as name
    from pg_class c
    join our_schemas s on s.oid = c.relnamespace
    where c.relkind in ('r', 'p', 'v', 'm', 'f')
  ),
  privileges as (
    select unnest(array[
      'SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN'
    ]) as privilege
  ),
  found as (
    -- The two has_*_privilege calls count grants to PUBLIC as well, and the second also
    -- counts grants on single columns.
    select format('anon holds %s on %s', p.privilege, r.name) as problem
    from relations r
    cross join privileges p
    where not (r.nspname = 'published' and p.privilege = 'SELECT')
      and (has_table_privilege('anon', r.oid, p.privilege)
           or (p.privilege in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
               and has_any_column_privilege('anon', r.oid, p.privilege)))
    union all
    select format('anon cannot read %s', r.name)
    from relations r
    where r.nspname = 'published' and not has_table_privilege('anon', r.oid, 'SELECT')
    union all
    select format('%s is not a view', r.name)
    from relations r
    where r.nspname = 'published' and r.relkind <> 'v'
    union all
    select format('%s is not a security barrier', r.name)
    from relations r
    where r.nspname = 'published'
      and not coalesce(r.reloptions @> array['security_barrier=true'], false)
    union all
    -- `public` is Supabase's default schema: anon may use it, but holds nothing in it.
    select format('anon can use schema %s', s.nspname)
    from our_schemas s
    where s.nspname not in ('public', 'published')
      and has_schema_privilege('anon', s.oid, 'USAGE')
    union all
    select format('anon can create in schema %s', s.nspname)
    from our_schemas s
    where has_schema_privilege('anon', s.oid, 'CREATE')
    union all
    select 'anon cannot use schema published'
    where not has_schema_privilege('anon', 'published', 'USAGE')
    union all
    -- Postgres lets everyone run a new function unless its migration revokes that, and a
    -- security definer one would get round every check above. One is meant for anon: the way
    -- in for the phone's nutrition (ADR 0003), which scripts/verify-nutrition.sql checks.
    select format('anon can run %s', p.oid::regprocedure)
    from pg_proc p
    join our_schemas s on s.oid = p.pronamespace
    where has_schema_privilege('anon', s.oid, 'USAGE')
      and has_function_privilege('anon', p.oid, 'EXECUTE')
      and p.oid <> 'public.receive_nutrition(text, jsonb)'::regprocedure
      and not exists (
        select 1 from pg_depend d
        where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'
      )
    union all
    select format('authenticated can use schema %s', s.nspname)
    from our_schemas s
    where s.nspname in ('published', 'publishing', 'ingestion', 'backup')
      and has_schema_privilege('authenticated', s.oid, 'USAGE')
    union all
    select format('authenticated holds %s on %s', p.privilege, r.name)
    from relations r
    cross join privileges p
    where r.nspname in ('publishing', 'ingestion', 'backup')
      and has_table_privilege('authenticated', r.oid, p.privilege)
    union all
    -- Shows that a view uses the shared filter, not that it uses it correctly: each view
    -- still needs its own rows checked below. An Unpublished day never affects reading
    -- (#165), so its views are exempt, each by name.
    select format('%s does not filter on publishing.owner_unpublished_days', r.name)
    from relations r
    where r.nspname = 'published'
      and r.name not in (
        'published.currently_reading', 'published.finished_books', 'published.want_to_read'
      )
      and not exists (
        select 1
        from pg_rewrite w
        join pg_depend d on d.classid = 'pg_rewrite'::regclass and d.objid = w.oid
        where w.ev_class = r.oid
          and d.refclassid = 'pg_class'::regclass
          and d.refobjid = to_regclass('publishing.owner_unpublished_days')
      )
  )
  select string_agg(problem, E'\n' order by problem) into problems from found;

  if problems is not null then
    raise exception E'the public read path is not as expected:\n%', problems;
  end if;
end
$$;

-- Adding a column to a published view is a publishing decision, so the list is pinned.
do $$
declare
  columns text;
begin
  select string_agg(format('%s.%s', table_name, column_name), ', ' order by table_name, ordinal_position)
  into columns
  from information_schema.columns
  where table_schema = 'published';

  if columns is distinct from
     'currently_reading.position, currently_reading.title, currently_reading.author, '
     'currently_reading.cover_url, '
     'daily_calories.day, daily_calories.calories_eaten_kcal, '
     'daily_calories.calories_expended_kcal, daily_calories.calorie_goal_kcal, '
     'daily_calories.untracked_food_day, daily_calories.protein_eaten_g, '
     'daily_calories.carbohydrates_eaten_g, daily_calories.fat_eaten_g, '
     'daily_github.day, daily_github.detail, daily_github.contributions, '
     'daily_health.day, daily_health.weight_kg, daily_health.total_sleep_seconds, '
     'daily_health.resting_heart_rate_bpm, daily_health.vo2_max, '
     'daily_steps.day, daily_steps.steps, '
     'finished_books.finished_on, finished_books.title, finished_books.author, '
     'finished_books.cover_url, finished_books.goodreads_book_id, '
     'run_laps.run_id, run_laps.position, run_laps.distance_meters, run_laps.duration_seconds, '
     'run_laps.average_heart_rate_bpm, run_laps.elevation_gain_meters, '
     'run_laps.elevation_loss_meters, '
     'runs.id, runs.activity_type, runs.local_day, runs.started_at, runs.duration_seconds, '
     'runs.moving_duration_seconds, runs.elapsed_duration_seconds, runs.distance_meters, '
     'runs.calories_kcal, runs.average_heart_rate_bpm, runs.maximum_heart_rate_bpm, '
     'runs.elevation_gain_meters, runs.elevation_loss_meters, '
     'runs.maximum_speed_mps, runs.average_cadence_spm, runs.maximum_cadence_spm, '
     'runs.average_power_watts, runs.maximum_power_watts, runs.normalized_power_watts, '
     'runs.aerobic_training_effect, runs.anaerobic_training_effect, runs.temperature_c, '
     'runs.relative_humidity_percent, runs.wind_speed_mph, '
     'runs.precipitation_mm, '
     'want_to_read.position, want_to_read.title, want_to_read.author, want_to_read.cover_url, '
     'want_to_read.goodreads_book_id, '
     'workout_exercises.id, workout_exercises.workout_id, workout_exercises.position, '
     'workout_exercises.title, workout_exercises.notes, workout_exercises.superset_id, '
     'workout_sets.id, workout_sets.exercise_id, workout_sets.position, workout_sets.type, '
     'workout_sets.weight_kg, workout_sets.reps, workout_sets.rpe, '
     'workout_sets.distance_meters, workout_sets.duration_seconds, workout_sets.custom_metric, '
     'workouts.id, workouts.day, workouts.name, workouts.started_at, '
     'workouts.duration_seconds, workouts.active_sets, workouts.total_reps, '
     'workouts.total_volume_kg' then
    raise exception 'published columns are not as expected: %', columns;
  end if;
end
$$;

-- Rows. Two throwaway users, the first of them the published owner.
select set_config('test.owner_id', gen_random_uuid()::text, true),
       set_config('test.other_id', gen_random_uuid()::text, true);

insert into auth.users (id)
values (current_setting('test.owner_id')::uuid),
       (current_setting('test.other_id')::uuid);

insert into public.daily_health_metrics (user_id, day, steps, source, provider)
values
  (current_setting('test.owner_id')::uuid, '1900-01-01', 1234, 'garmin', 'garmin_connect_unofficial'),
  (current_setting('test.owner_id')::uuid, '1900-01-02', 0, 'garmin', 'garmin_connect_unofficial'),
  (current_setting('test.owner_id')::uuid, '1900-01-03', null, 'garmin', 'garmin_connect_unofficial'),
  (current_setting('test.other_id')::uuid, '1900-01-01', 9999, 'garmin', 'garmin_connect_unofficial'),
  (current_setting('test.other_id')::uuid, '1900-01-04', 9999, 'garmin', 'garmin_connect_unofficial');

insert into public.weight_entries (user_id, recorded_at, weight_kg, entered_unit)
values (current_setting('test.owner_id')::uuid, '1900-01-01 12:00+00', 80, 'kg');

insert into public.github_accounts
  (id, user_id, github_user_id, github_node_id, login, label, detail, last_synced_at)
select gen_random_uuid(), current_setting(who)::uuid, github_id, 'test-node', 'test-login',
       'test-label', detail, now()
from (values
  ('test.owner_id', 1, 'full'), ('test.owner_id', 2, 'counts_only'), ('test.other_id', 1, 'full')
) as accounts (who, github_id, detail);

insert into public.github_daily_contributions (user_id, account_id, local_day, kind, count)
select user_id, id, '1900-01-01', 'commit', 1
from public.github_accounts
where user_id = current_setting('test.owner_id')::uuid;

-- With no published owner, nothing is published.
delete from publishing.published_owner;
set local role anon;
do $$
begin
  if exists (select 1 from published.daily_steps) then
    raise exception 'steps are published with no published owner set';
  end if;
  if exists (select 1 from published.daily_calories) then
    raise exception 'calories are published with no published owner set';
  end if;
  if exists (select 1 from published.daily_health) then
    raise exception 'health readings are published with no published owner set';
  end if;
  if exists (select 1 from published.daily_github) then
    raise exception 'GitHub contributions are published with no published owner set';
  end if;
end
$$;
set local role postgres;

insert into publishing.published_owner (user_id)
values (current_setting('test.owner_id')::uuid);

-- The setting cannot hold a second owner.
do $$
begin
  begin
    insert into publishing.published_owner (user_id)
    values (current_setting('test.other_id')::uuid);
    raise exception 'a second published owner was accepted';
  exception
    when unique_violation then null;
  end;
  begin
    insert into publishing.published_owner (singleton, user_id)
    values (false, current_setting('test.other_id')::uuid);
    raise exception 'a second published owner was accepted';
  exception
    when check_violation then null;
  end;
end
$$;

set local role anon;
do $$
declare
  published_rows text;
  statement text;
begin
  -- The positive case. A day of 0 steps is a reading; a day with none stored is not.
  select string_agg(format('%s=%s', day, steps), ', ' order by day)
  into published_rows
  from published.daily_steps;

  if published_rows is distinct from '1900-01-01=1234, 1900-01-02=0' then
    raise exception 'anon does not see exactly the published owner''s steps: %', published_rows;
  end if;

  foreach statement in array array[
    'select 1 from public.daily_health_metrics',
    'select 1 from public.weight_entries',
    'select 1 from public.github_accounts',
    'select 1 from public.github_daily_contributions',
    'select 1 from public.github_commits',
    'select 1 from public.fitness_activities',
    'select 1 from public.fitness_exercises',
    'select 1 from public.fitness_sets',
    'select 1 from public.sync_runs',
    'select 1 from public.daily_nutrition',
    'select 1 from ingestion.nutrition_token',
    'select 1 from backup.public_key',
    'select 1 from public.books',
    'select 1 from public.read_throughs',
    'select 1 from public.fitness_activity_laps',
    'select 1 from weather.run_weather',
    'select 1 from publishing.published_owner',
    'select 1 from public.unpublished_days',
    'select 1 from publishing.owner_unpublished_days'
  ]
  loop
    begin
      execute statement;
      raise exception 'anon can run: %', statement;
    exception
      when insufficient_privilege then null;
    end;
  end loop;
end
$$;
set local role postgres;

-- Unpublished days. The other user hides the owner's first day, which must change
-- nothing. The owner hides the second: only that day goes, not the ones either side.
insert into public.daily_health_metrics (user_id, day, steps, source, provider)
values
  (current_setting('test.owner_id')::uuid, '1900-01-05', 55, 'garmin', 'garmin_connect_unofficial'),
  (current_setting('test.owner_id')::uuid, '1900-01-06', 66, 'garmin', 'garmin_connect_unofficial'),
  (current_setting('test.owner_id')::uuid, '1900-01-07', 77, 'garmin', 'garmin_connect_unofficial');

insert into public.unpublished_days (user_id, day)
values
  (current_setting('test.other_id')::uuid, '1900-01-01'),
  (current_setting('test.owner_id')::uuid, '1900-01-06');

set local role anon;
do $$
declare
  published_rows text;
begin
  select string_agg(format('%s=%s', day, steps), ', ' order by day)
  into published_rows
  from published.daily_steps;

  if published_rows is distinct from
     '1900-01-01=1234, 1900-01-02=0, 1900-01-05=55, 1900-01-07=77' then
    raise exception 'an unpublished day does not hide exactly itself: %', published_rows;
  end if;
end
$$;
set local role postgres;

-- The private record keeps the day, and republishing brings it back.
do $$
begin
  if not exists (
    select 1 from public.daily_health_metrics
    where user_id = current_setting('test.owner_id')::uuid and day = '1900-01-06' and steps = 66
  ) then
    raise exception 'unpublishing a day changed the private record';
  end if;
end
$$;

delete from public.unpublished_days
where user_id = current_setting('test.owner_id')::uuid and day = '1900-01-06';

set local role anon;
do $$
begin
  if not exists (select 1 from published.daily_steps where day = '1900-01-06' and steps = 66) then
    raise exception 'a republished day did not come back';
  end if;
end
$$;
set local role postgres;

-- Daily health (#179), on a clean slate: weight, sleep, resting heart rate and VO2 max.
delete from public.weight_entries where user_id = current_setting('test.owner_id')::uuid;
delete from public.daily_health_metrics where user_id = current_setting('test.owner_id')::uuid;

-- Weight goes on the Local day of its weigh-in time. In 2026 the clocks go forward on
-- 29 March and back on 25 October, both at 01:00 UTC. Each weight is there once, so the
-- result shows where every weigh-in landed.
insert into public.weight_entries (user_id, recorded_at, weight_kg, entered_unit)
values
  -- Winter: London is on UTC, so the day changes at 00:00 UTC.
  (current_setting('test.owner_id')::uuid, '2026-01-10 23:59:59+00', 70.1, 'kg'),
  (current_setting('test.owner_id')::uuid, '2026-01-11 00:00:00+00', 70.2, 'kg'),
  -- Forward: 29 March starts at 00:00 UTC, and 30 March already at 23:00 UTC.
  (current_setting('test.owner_id')::uuid, '2026-03-28 23:30:00+00', 71.1, 'kg'),
  (current_setting('test.owner_id')::uuid, '2026-03-29 22:59:59+00', 71.2, 'kg'),
  (current_setting('test.owner_id')::uuid, '2026-03-29 23:00:00+00', 71.3, 'kg'),
  -- Summer: 00:30 in London is still the day before in UTC.
  (current_setting('test.owner_id')::uuid, '2026-07-14 23:30:00+00', 72.1, 'kg'),
  -- Back: 25 October starts at 23:00 UTC the day before, and 26 October at 00:00 UTC.
  (current_setting('test.owner_id')::uuid, '2026-10-24 22:59:59+00', 73.1, 'kg'),
  (current_setting('test.owner_id')::uuid, '2026-10-24 23:00:00+00', 73.2, 'kg'),
  (current_setting('test.owner_id')::uuid, '2026-10-26 00:00:00+00', 73.4, 'kg'),
  -- A second weigh-in on 25 October, 25 hours long: the earliest is the day's weight.
  (current_setting('test.owner_id')::uuid, '2026-10-25 23:59:59+00', 73.3, 'kg'),
  (current_setting('test.other_id')::uuid, '2026-10-20 12:00:00+00', 99, 'kg');

set local role anon;
do $$
declare
  published_rows text;
begin
  select string_agg(format('%s=%s', day, weight_kg::float8), ', ' order by day)
  into published_rows
  from published.daily_health;

  if published_rows is distinct from
     '2026-01-10=70.1, 2026-01-11=70.2, '
     '2026-03-28=71.1, 2026-03-29=71.2, 2026-03-30=71.3, '
     '2026-07-15=72.1, '
     '2026-10-24=73.1, 2026-10-25=73.2, 2026-10-26=73.4' then
    raise exception 'weights are not on their Local days: %', published_rows;
  end if;
end
$$;
set local role postgres;

-- One row per day, whichever of the two tables has readings for it. A day with none of
-- these readings, such as one with only steps, has no row.
delete from public.weight_entries where user_id = current_setting('test.owner_id')::uuid;

insert into public.weight_entries (user_id, recorded_at, weight_kg, entered_unit)
values
  (current_setting('test.owner_id')::uuid, '1900-02-01 12:00+00', 80, 'kg'),
  (current_setting('test.owner_id')::uuid, '1900-02-03 12:00+00', 81, 'lb'),
  (current_setting('test.owner_id')::uuid, '1900-02-05 12:00+00', 82, 'kg');

insert into public.daily_health_metrics
  (user_id, day, steps, total_sleep_seconds, resting_heart_rate_bpm, vo2_max, source, provider)
values
  (current_setting('test.owner_id')::uuid, '1900-02-01', 1, 27000, 52, 51.5, 'garmin', 'garmin_connect_unofficial'),
  (current_setting('test.owner_id')::uuid, '1900-02-02', 1, null, 53, null, 'garmin', 'garmin_connect_unofficial'),
  (current_setting('test.owner_id')::uuid, '1900-02-04', 1, null, null, null, 'garmin', 'garmin_connect_unofficial'),
  (current_setting('test.owner_id')::uuid, '1900-02-05', 1, 28000, 54, 52, 'garmin', 'garmin_connect_unofficial'),
  (current_setting('test.owner_id')::uuid, '1900-02-06', 1, 29000, null, null, 'garmin', 'garmin_connect_unofficial'),
  (current_setting('test.other_id')::uuid, '1900-02-03', 1, 99, 99, 99, 'garmin', 'garmin_connect_unofficial');

-- 3 February has only a weight, 5 February everything and 6 February only a Garmin
-- reading. The other user hides 1 February, which must change nothing.
insert into public.unpublished_days (user_id, day)
values
  (current_setting('test.owner_id')::uuid, '1900-02-03'),
  (current_setting('test.owner_id')::uuid, '1900-02-05'),
  (current_setting('test.owner_id')::uuid, '1900-02-06'),
  (current_setting('test.other_id')::uuid, '1900-02-01');

create function pg_temp.published_health() returns text language sql as $$
  select string_agg(
    format('%s=%s/%s/%s/%s', day, coalesce(weight_kg::float8::text, '-'),
           coalesce(total_sleep_seconds::text, '-'), coalesce(resting_heart_rate_bpm::text, '-'),
           coalesce(vo2_max::text, '-')),
    ', ' order by day)
  from published.daily_health
$$;

set local role anon;
do $$
begin
  if pg_temp.published_health() is distinct from
     '1900-02-01=80/27000/52/51.5, 1900-02-02=-/-/53/-' then
    raise exception 'health readings are not as expected with days hidden: %',
      pg_temp.published_health();
  end if;
end
$$;
set local role postgres;

delete from public.unpublished_days where user_id = current_setting('test.owner_id')::uuid;

set local role anon;
do $$
begin
  if pg_temp.published_health() is distinct from
     '1900-02-01=80/27000/52/51.5, 1900-02-02=-/-/53/-, 1900-02-03=81/-/-/-, '
     '1900-02-05=82/28000/54/52, 1900-02-06=-/29000/-/-' then
    raise exception 'republished health readings did not come back: %',
      pg_temp.published_health();
  end if;
end
$$;
set local role postgres;

-- Daily calories (#180), on a clean slate: the three values and the untracked food day
-- flag. London's today, not UTC's: they differ for an hour every summer night.
delete from public.daily_health_metrics where user_id = current_setting('test.owner_id')::uuid;
delete from public.unpublished_days where user_id = current_setting('test.owner_id')::uuid;
select set_config('test.today', (now() at time zone 'Europe/London')::date::text, true);

-- Every untracked day below has a goal, as Garmin sends one whether or not food was logged.
insert into public.daily_health_metrics
  (user_id, day, steps, consumed_calories_kcal, total_calories_kcal, calorie_goal_kcal, source, provider)
values
  -- Either side of the MFP link date.
  (current_setting('test.owner_id')::uuid, '2026-09-27', 1, null, 2500, 2000, 'garmin', 'garmin_connect_unofficial'),
  (current_setting('test.owner_id')::uuid, '2026-09-28', 1, null, 2501, 2000, 'garmin', 'garmin_connect_unofficial'),
  -- Food was logged, and a logged 0 is a value.
  (current_setting('test.owner_id')::uuid, '2026-10-01', 1, 1800, 2502, 2000, 'garmin', 'garmin_connect_unofficial'),
  (current_setting('test.owner_id')::uuid, '2026-10-02', 1, 0, 2503, 2000, 'garmin', 'garmin_connect_unofficial'),
  -- Nothing from Garmin but the goal, which is a setting: a gap in the source.
  (current_setting('test.owner_id')::uuid, '2026-10-03', null, null, null, 2000, 'garmin', 'garmin_connect_unofficial'),
  -- The clocks go back on 25 October: the 24th ends at 23:00 UTC, the 25th at 00:00 UTC.
  (current_setting('test.owner_id')::uuid, '2026-10-24', 1, null, null, 2000, 'garmin', 'garmin_connect_unofficial'),
  (current_setting('test.owner_id')::uuid, '2026-10-25', null, null, 2504, null, 'garmin', 'garmin_connect_unofficial'),
  (current_setting('test.owner_id')::uuid, current_setting('test.today')::date, 1, null, 900, 2000, 'garmin', 'garmin_connect_unofficial'),
  (current_setting('test.other_id')::uuid, '2026-10-04', 1, 9999, 9999, 9999, 'garmin', 'garmin_connect_unofficial');

create function pg_temp.published_calories() returns text language sql as $$
  select string_agg(
    format('%s=%s/%s/%s', day, coalesce(calories_eaten_kcal::text, '-'),
           coalesce(calories_expended_kcal::text, '-'), coalesce(calorie_goal_kcal::text, '-')),
    ', ' order by day)
  from published.daily_calories
$$;

-- A null flag would be neither, so it is reported as a day of its own.
create function pg_temp.untracked_food_days() returns text language sql as $$
  select coalesce(string_agg(day::text || case when untracked_food_day is null then '?' else '' end,
                             ', ' order by day), 'none')
  from published.daily_calories
  where untracked_food_day is not false
$$;

-- No Garmin Worker run: another source's, or another user's, says nothing about Garmin.
insert into public.sync_runs (user_id, source, last_succeeded_at)
values
  (current_setting('test.owner_id')::uuid, 'hevy', now()),
  (current_setting('test.other_id')::uuid, 'garmin', now());

set local role anon;
do $$
begin
  if pg_temp.published_calories() is distinct from
     '2026-09-27=-/2500/2000, 2026-09-28=-/2501/2000, 2026-10-01=1800/2502/2000, '
     '2026-10-02=0/2503/2000, 2026-10-03=-/-/2000, 2026-10-24=-/-/2000, 2026-10-25=-/2504/-, '
     || current_setting('test.today') || '=-/900/2000' then
    raise exception 'calories are not as expected: %', pg_temp.published_calories();
  end if;
  if pg_temp.untracked_food_days() <> 'none' then
    raise exception 'untracked food days without a Garmin run: %', pg_temp.untracked_food_days();
  end if;
end
$$;
set local role postgres;

-- The flag for each time of the latest Garmin Worker run. Until a run completes after a
-- day has ended, nothing shows Garmin was working for it. Today is never flagged, even by a run stamped
-- in the future by a fast clock.
insert into public.sync_runs (user_id, source, last_succeeded_at)
values (current_setting('test.owner_id')::uuid, 'garmin', '2026-09-28 12:00+00');

do $$
declare
  runs constant text[][] := array[
    ['2026-09-28 22:59:59+00', 'none'],
    ['2026-09-28 23:00:00+00', '2026-09-28'],
    ['2026-10-24 22:59:59+00', '2026-09-28'],
    ['2026-10-24 23:00:00+00', '2026-09-28, 2026-10-24'],
    ['2026-10-25 23:59:59+00', '2026-09-28, 2026-10-24'],
    ['2026-10-26 00:00:00+00', '2026-09-28, 2026-10-24, 2026-10-25'],
    [now()::text, '2026-09-28, 2026-10-24, 2026-10-25'],
    [(now() + interval '3 days')::text, '2026-09-28, 2026-10-24, 2026-10-25']
  ];
  flagged text;
begin
  for i in 1 .. array_length(runs, 1) loop
    update public.sync_runs set last_succeeded_at = runs[i][1]::timestamptz
    where user_id = current_setting('test.owner_id')::uuid and source = 'garmin';

    set local role anon;
    flagged := pg_temp.untracked_food_days();
    set local role postgres;

    if flagged <> runs[i][2] then
      raise exception 'untracked food days after a run at % are %, not %',
        runs[i][1], flagged, runs[i][2];
    end if;
  end loop;
end
$$;

-- Garmin works again, but only after an outage longer than the days a run re-reads: the
-- 28th was last fetched before it ended, so food logged later that day would be missing.
update public.daily_health_metrics set synced_at = '2026-09-28 22:59:59+00'
where user_id = current_setting('test.owner_id')::uuid and day = '2026-09-28';

set local role anon;
do $$
begin
  if pg_temp.untracked_food_days() <> '2026-10-24, 2026-10-25' then
    raise exception 'a day not fetched since it ended is flagged: %', pg_temp.untracked_food_days();
  end if;
end
$$;
set local role postgres;

-- An unpublished day goes, whether food was logged or not. The other user hides the 25th,
-- which must change nothing.
insert into public.unpublished_days (user_id, day)
values
  (current_setting('test.owner_id')::uuid, '2026-10-01'),
  (current_setting('test.owner_id')::uuid, '2026-10-24'),
  (current_setting('test.other_id')::uuid, '2026-10-25');

set local role anon;
do $$
begin
  if exists (select 1 from published.daily_calories where day in ('2026-10-01', '2026-10-24'))
     or (select count(*) from published.daily_calories) <> 6 then
    raise exception 'unpublished days do not hide exactly themselves from calories: %',
      pg_temp.published_calories();
  end if;
end
$$;
set local role postgres;

-- The switch-over to the phone (#240): from the earliest day it delivered, Calories eaten and
-- Macros are the phone's and Garmin's figure is ignored. Days are counted back from today,
-- because every ended day since the switch-over has a row.
create function pg_temp.days_ago(n integer) returns date language sql as $$
  select current_setting('test.today')::date - n
$$;

-- Each day since the one before the switch-over, as
-- days ago=eaten/expended/goal/protein/carbohydrates/fat, then ! if food went untracked.
create function pg_temp.switch_over_days() returns text language sql as $$
  select string_agg(
    format('%s=%s/%s/%s/%s/%s/%s%s', current_setting('test.today')::date - day,
           coalesce(calories_eaten_kcal::text, '-'), coalesce(calories_expended_kcal::text, '-'),
           coalesce(calorie_goal_kcal::text, '-'), coalesce(protein_eaten_g::text, '-'),
           coalesce(carbohydrates_eaten_g::text, '-'), coalesce(fat_eaten_g::text, '-'),
           case untracked_food_day when true then '!' when false then '' else '?' end),
    ', ' order by day)
  from published.daily_calories
  where day >= pg_temp.days_ago(6)
$$;

create function pg_temp.days_before_switch_over() returns text language sql as $$
  select string_agg(to_jsonb(calories)::text, ', ' order by day)
  from published.daily_calories as calories
  where day < pg_temp.days_ago(5)
$$;

-- Garmin has a figure for food on days the phone has too, and on days it does not. The days
-- were last fetched before they ended, which no longer matters after the switch-over.
insert into public.daily_health_metrics
  (user_id, day, steps, consumed_calories_kcal, total_calories_kcal, calorie_goal_kcal, source, provider, synced_at)
select current_setting('test.owner_id')::uuid, pg_temp.days_ago(ago), 1, eaten, 2600, 2000,
       'garmin', 'garmin_connect_unofficial', '2026-09-01 12:00+00'
from (values (6, 1500), (5, 1111), (4, 1222), (1, null)) as garmin (ago, eaten);
update public.daily_health_metrics set consumed_calories_kcal = 333
where user_id = current_setting('test.owner_id')::uuid and day = pg_temp.days_ago(0);

select set_config('test.before', pg_temp.days_before_switch_over(), true);

-- Another user's phone, sending for longer, moves nothing.
insert into public.daily_nutrition
  (user_id, day, calories_kcal, protein_g, carbohydrates_g, fat_g)
values
  (current_setting('test.other_id')::uuid, pg_temp.days_ago(20), 9999, 999, 999, 999),
  (current_setting('test.owner_id')::uuid, pg_temp.days_ago(5), 2005, 155, 205, 65),
  -- No Garmin row for this day, nor for the day after it, which has nothing at all.
  (current_setting('test.owner_id')::uuid, pg_temp.days_ago(3), 2003, 153, 203, 63),
  -- A logged 0 is a value.
  (current_setting('test.owner_id')::uuid, pg_temp.days_ago(1), 0, 0, 0, 0);

set local role anon;
do $$
begin
  if pg_temp.switch_over_days() is distinct from
     '6=1500/2600/2000/-/-/-, 5=2005/2600/2000/155/205/65, 4=-/2600/2000/-/-/-!, '
     '3=2003/-/-/153/203/63, 2=-/-/-/-/-/-!, 1=0/2600/2000/0/0/0, 0=-/900/2000/-/-/-' then
    raise exception 'calories around the switch-over are not as expected: %',
      pg_temp.switch_over_days();
  end if;
  if pg_temp.days_before_switch_over() is distinct from current_setting('test.before') then
    raise exception 'the switch-over changed the days before it: %, not %',
      pg_temp.days_before_switch_over(), current_setting('test.before');
  end if;
end
$$;
set local role postgres;

-- Today shows what the phone has sent so far. Hiding the switch-over day hides that day and
-- does not move the switch-over; hiding an untracked day hides that it was one.
insert into public.daily_nutrition
  (user_id, day, calories_kcal, protein_g, carbohydrates_g, fat_g)
values (current_setting('test.owner_id')::uuid, pg_temp.days_ago(0), 700, 70, 71, 72);
insert into public.unpublished_days (user_id, day)
values
  (current_setting('test.owner_id')::uuid, pg_temp.days_ago(5)),
  (current_setting('test.owner_id')::uuid, pg_temp.days_ago(3)),
  (current_setting('test.owner_id')::uuid, pg_temp.days_ago(2));

set local role anon;
do $$
begin
  if pg_temp.switch_over_days() is distinct from
     '6=1500/2600/2000/-/-/-, 4=-/2600/2000/-/-/-!, 1=0/2600/2000/0/0/0, '
     '0=700/900/2000/70/71/72' then
    raise exception 'unpublished days do not hide exactly their nutrition: %',
      pg_temp.switch_over_days();
  end if;
end
$$;
set local role postgres;

-- Runs (#181). Each activity's distance is unique, so the results below name activities by
-- it. The owner has a run with weather, a treadmill run without, a run on a hidden day, a
-- trail run, a walk and a workout; the other user has a run.
insert into public.fitness_activities
  (user_id, source, provider, external_id, activity_name, activity_type, local_day, started_at, distance_meters)
values
  (current_setting('test.owner_id')::uuid, 'garmin', 'garmin_connect_unofficial', 'r1', 'Exampletown Running', 'running', '1900-03-01', '1900-03-01 08:00+00', 1001),
  (current_setting('test.owner_id')::uuid, 'garmin', 'garmin_connect_unofficial', 'r2', 'Treadmill Running', 'treadmill_running', '1900-03-02', '1900-03-02 08:00+00', 1002),
  (current_setting('test.owner_id')::uuid, 'garmin', 'garmin_connect_unofficial', 'r3', 'Exampletown Running', 'running', '1900-03-03', '1900-03-03 08:00+00', 1003),
  (current_setting('test.owner_id')::uuid, 'garmin', 'garmin_connect_unofficial', 'r4', 'Exampletown Running', 'trail_running', '1900-03-04', '1900-03-04 08:00+00', 1004),
  (current_setting('test.owner_id')::uuid, 'garmin', 'garmin_connect_unofficial', 'w1', 'Exampletown Walking', 'walking', '1900-03-01', '1900-03-01 12:00+00', 2001),
  (current_setting('test.owner_id')::uuid, 'hevy', 'hevy_public_api', 'h1', 'Legs', 'strength_training', '1900-03-01', '1900-03-01 18:00+00', 2002),
  (current_setting('test.other_id')::uuid, 'garmin', 'garmin_connect_unofficial', 'o1', 'Exampletown Running', 'running', '1900-03-01', '1900-03-01 08:00+00', 9001);

-- One lap each, as long as the whole activity, and weather everywhere but the treadmill.
insert into public.fitness_activity_laps
  (user_id, fitness_activity_id, position, distance_meters, duration_seconds)
select user_id, id, 0, distance_meters, 300
from public.fitness_activities
where user_id in (current_setting('test.owner_id')::uuid, current_setting('test.other_id')::uuid);

insert into weather.run_weather
  (user_id, fitness_activity_id, hour_start, temperature_c, apparent_temperature_c,
   relative_humidity_percent, wind_speed_mph, precipitation_mm, source)
select user_id, id, started_at, 11.4, 9.2, 80.4, 7.4, 0.24, 'test'
from public.fitness_activities
where user_id in (current_setting('test.owner_id')::uuid, current_setting('test.other_id')::uuid)
  and source = 'garmin' and activity_type <> 'treadmill_running';

-- The other user hides the owner's first day, which must change nothing.
insert into public.unpublished_days (user_id, day)
values
  (current_setting('test.other_id')::uuid, '1900-03-01'),
  (current_setting('test.owner_id')::uuid, '1900-03-03');

-- Each run as distance@temperature, then each lap by its distance.
create function pg_temp.published_runs() returns text language sql as $$
  select concat(
    (select string_agg(format('%s@%s', distance_meters, coalesce(temperature_c::text, '-')), ', '
                       order by distance_meters)
     from published.runs),
    ' / ',
    (select string_agg(distance_meters::text, ', ' order by distance_meters)
     from published.run_laps)
  )
$$;

set local role anon;
do $$
begin
  if pg_temp.published_runs() is distinct from
     '1001@11, 1002@-, 1004@11 / 1001, 1002, 1004' then
    raise exception 'runs are not as expected with a day hidden: %', pg_temp.published_runs();
  end if;

  if exists (
    select 1 from published.run_laps as laps
    left join published.runs as runs on runs.id = laps.run_id
    where runs.distance_meters is distinct from laps.distance_meters
  ) then
    raise exception 'a published lap does not belong to its run';
  end if;

  -- Anyone can query the view, so its weather is no more exact than the pages show.
  if exists (
    select 1 from published.runs
    where temperature_c is not null
      and (temperature_c, relative_humidity_percent, wind_speed_mph, precipitation_mm)
          is distinct from (11, 80, 7, 0.2::double precision)
  ) then
    raise exception 'published run weather is not rounded';
  end if;

  -- Garmin puts the town in an activity's name, and no location is published.
  if exists (select 1 from published.runs where to_jsonb(runs)::text ilike '%exampletown%') then
    raise exception 'a published run carries its place name';
  end if;
end
$$;
set local role postgres;

delete from public.unpublished_days
where user_id = current_setting('test.owner_id')::uuid and day = '1900-03-03';

set local role anon;
do $$
begin
  if pg_temp.published_runs() is distinct from
     '1001@11, 1002@-, 1003@11, 1004@11 / 1001, 1002, 1003, 1004' then
    raise exception 'a republished run did not come back: %', pg_temp.published_runs();
  end if;
end
$$;
set local role postgres;

-- With no published owner, no run is published.
delete from publishing.published_owner;
set local role anon;
do $$
begin
  if exists (select 1 from published.runs) or exists (select 1 from published.run_laps) then
    raise exception 'runs are published with no published owner set';
  end if;
end
$$;
set local role postgres;

-- Leave the next section a clean slate; laps and weather go with their activity.
insert into publishing.published_owner (user_id)
values (current_setting('test.owner_id')::uuid);
delete from public.fitness_activities
where user_id in (current_setting('test.owner_id')::uuid, current_setting('test.other_id')::uuid);
delete from public.unpublished_days
where user_id in (current_setting('test.owner_id')::uuid, current_setting('test.other_id')::uuid);

-- Workouts (#182), named for whose they are and their day. The owner's Garmin activity is
-- not a workout. Each has one exercise with one set, both named after it.
insert into public.fitness_activities
  (user_id, source, provider, external_id, activity_name, activity_type, local_day, started_at)
values
  (current_setting('test.owner_id')::uuid, 'hevy', 'hevy_public_api', 'w1', 'owner-1', 'strength_training', '1900-03-01', '1900-03-01 12:00+00'),
  -- Starts late on 1 March in UTC, but counts towards 2 March: the stored Local day decides.
  (current_setting('test.owner_id')::uuid, 'hevy', 'hevy_public_api', 'w2', 'owner-2', 'strength_training', '1900-03-02', '1900-03-01 23:30+00'),
  (current_setting('test.owner_id')::uuid, 'hevy', 'hevy_public_api', 'w3', 'owner-3', 'strength_training', '1900-03-03', '1900-03-03 12:00+00'),
  (current_setting('test.owner_id')::uuid, 'garmin', 'garmin_connect_unofficial', 'g1', 'owner-garmin', 'running', '1900-03-01', '1900-03-01 12:00+00'),
  (current_setting('test.other_id')::uuid, 'hevy', 'hevy_public_api', 'w1', 'other-1', 'strength_training', '1900-03-01', '1900-03-01 12:00+00');

insert into public.fitness_exercises (user_id, fitness_activity_id, position, title)
select user_id, id, 0, activity_name
from public.fitness_activities
where user_id in (current_setting('test.owner_id')::uuid, current_setting('test.other_id')::uuid);

insert into public.fitness_sets (user_id, fitness_exercise_id, position, type, reps)
select user_id, id, 0, 'normal', right(title, 1)::integer
from public.fitness_exercises
where user_id in (current_setting('test.owner_id')::uuid, current_setting('test.other_id')::uuid)
  and title <> 'owner-garmin';

insert into public.fitness_sets (user_id, fitness_exercise_id, position, type, reps)
select user_id, id, 0, 'normal', 99
from public.fitness_exercises
where user_id = current_setting('test.owner_id')::uuid and title = 'owner-garmin';

-- What each of the three views shows, read on its own so that one leaking a row the
-- others hide is not masked by a join.
create function pg_temp.published_workouts() returns text language sql as $$
  select format('%s | %s | %s',
    (select string_agg(name, ' ' order by name) from published.workouts),
    (select string_agg(title, ' ' order by title) from published.workout_exercises),
    (select string_agg(reps::text, ' ' order by reps) from published.workout_sets))
$$;

-- All of them with the owner set, and none without.
set local role anon;
do $$
begin
  if pg_temp.published_workouts() is distinct from
     'owner-1 owner-2 owner-3 | owner-1 owner-2 owner-3 | 1 2 3' then
    raise exception 'anon does not see exactly the published owner''s workouts: %',
      pg_temp.published_workouts();
  end if;
end
$$;
set local role postgres;

delete from publishing.published_owner;
set local role anon;
do $$
begin
  if pg_temp.published_workouts() is distinct from ' |  | ' then
    raise exception 'workouts are published with no published owner set: %',
      pg_temp.published_workouts();
  end if;
end
$$;
set local role postgres;
insert into publishing.published_owner (user_id)
values (current_setting('test.owner_id')::uuid);

-- Unpublished days for workouts. The other user hides a day of the owner's,
-- which must change nothing. Hiding 2 March takes that workout, its exercises and its sets.
insert into public.unpublished_days (user_id, day)
values
  (current_setting('test.other_id')::uuid, '1900-03-01'),
  (current_setting('test.owner_id')::uuid, '1900-03-02');

set local role anon;
do $$
begin
  if pg_temp.published_workouts() is distinct from 'owner-1 owner-3 | owner-1 owner-3 | 1 3' then
    raise exception 'an unpublished day does not hide exactly its own workouts: %',
      pg_temp.published_workouts();
  end if;
end
$$;
set local role postgres;

delete from public.unpublished_days
where user_id = current_setting('test.owner_id')::uuid and day = '1900-03-02';

set local role anon;
do $$
begin
  if pg_temp.published_workouts() is distinct from
     'owner-1 owner-2 owner-3 | owner-1 owner-2 owner-3 | 1 2 3' then
    raise exception 'a republished day''s workouts did not come back: %',
      pg_temp.published_workouts();
  end if;
end
$$;
set local role postgres;

-- GitHub contributions (#183), on a clean slate.
delete from public.github_daily_contributions
where user_id = current_setting('test.owner_id')::uuid;

delete from public.unpublished_days
where user_id in (current_setting('test.owner_id')::uuid, current_setting('test.other_id')::uuid);

-- One number per account and day: every kind of contribution summed (#245).
create function pg_temp.published_github() returns text language sql as $$
  select string_agg(format('%s %s=%s', day, detail, contributions), ', ' order by day, detail)
  from published.daily_github
$$;

-- Each count is different, so a mix-up between kinds or accounts shows. The other user
-- has a day the owner does not.
insert into public.github_daily_contributions (user_id, account_id, local_day, kind, count)
select accounts.user_id, accounts.id, counts.day::date, counts.kind, counts.count
from public.github_accounts as accounts
join (values
  ('test.owner_id', 'full', '1900-03-01', 'commit', 1),
  ('test.owner_id', 'full', '1900-03-01', 'pull_request', 2),
  ('test.owner_id', 'full', '1900-03-01', 'review', 3),
  ('test.owner_id', 'full', '1900-03-01', 'issue', 4),
  ('test.owner_id', 'full', '1900-03-01', 'unsplit', 5),
  ('test.owner_id', 'counts_only', '1900-03-01', 'commit', 6),
  ('test.owner_id', 'counts_only', '1900-03-01', 'review', 7),
  ('test.owner_id', 'full', '1900-03-02', 'commit', 8),
  ('test.owner_id', 'counts_only', '1900-03-02', 'commit', 9),
  ('test.owner_id', 'full', '1900-03-03', 'commit', 0),
  ('test.other_id', 'full', '1900-03-01', 'commit', 99),
  ('test.other_id', 'full', '1900-03-04', 'commit', 99)
) as counts (who, detail, day, kind, count)
  on accounts.user_id = current_setting(counts.who)::uuid and accounts.detail = counts.detail;

-- A commit in a public repository, which the view must not let change anything: it once
-- named such repositories.
insert into public.github_commits
  (user_id, account_id, repo_node_id, repo_name_with_owner, repo_is_private, oid,
   message_headline, authored_at, local_day)
select user_id, id, 'o/public-a', 'o/public-a', false, 'a', 'test headline',
       '1900-03-01'::timestamptz, '1900-03-01'::date
from public.github_accounts
where user_id = current_setting('test.owner_id')::uuid and detail = 'full';

set local role anon;
do $$
begin
  if pg_temp.published_github() is distinct from
     '1900-03-01 counts_only=13, 1900-03-01 full=15, '
     '1900-03-02 counts_only=9, 1900-03-02 full=8, '
     '1900-03-03 full=0' then
    raise exception 'GitHub contributions are not as expected: %', pg_temp.published_github();
  end if;
end
$$;
set local role postgres;

-- The owner hides 2 March, which goes for both accounts; the other user hides 1 March,
-- which must change nothing.
insert into public.unpublished_days (user_id, day)
values
  (current_setting('test.owner_id')::uuid, '1900-03-02'),
  (current_setting('test.other_id')::uuid, '1900-03-01');

set local role anon;
do $$
begin
  if pg_temp.published_github() is distinct from
     '1900-03-01 counts_only=13, 1900-03-01 full=15, 1900-03-03 full=0' then
    raise exception 'a hidden GitHub day is still published: %',
      pg_temp.published_github();
  end if;
end
$$;
set local role postgres;

delete from public.unpublished_days where user_id = current_setting('test.owner_id')::uuid;

set local role anon;
do $$
begin
  if not exists (
    select 1 from published.daily_github
    where day = '1900-03-02' and detail = 'full' and contributions = 8
  ) then
    raise exception 'a republished GitHub day did not come back';
  end if;
end
$$;
set local role postgres;

-- Reading (#222, #223, #226): the books the owner is reading and wants to read, in shelf
-- order, and has finished, and nobody else's. The owner has hidden today, the day the books were stored and one was
-- finished, and that must change nothing.
insert into public.books
  (user_id, goodreads_review_id, goodreads_book_id, shelf, position, title, author, cover_url)
values
  (current_setting('test.owner_id')::uuid, '2', null, 'currently-reading', 1, 'owner-second', 'a', null),
  (current_setting('test.owner_id')::uuid, '1', null, 'currently-reading', 0, 'owner-first', 'a', 'https://example.com/1.jpg'),
  (current_setting('test.owner_id')::uuid, '3', '77', 'read', 0, 'owner-today', 'a', null),
  (current_setting('test.owner_id')::uuid, '4', null, 'read', 1, 'owner-undated', 'a', null),
  (current_setting('test.owner_id')::uuid, '6', null, 'to-read', 1, 'owner-wanted-second', 'a', null),
  (current_setting('test.owner_id')::uuid, '5', '88', 'to-read', 0, 'owner-wanted-first', 'a', null),
  (current_setting('test.other_id')::uuid, '5', null, 'to-read', 0, 'other-wanted', 'a', null),
  (current_setting('test.other_id')::uuid, '1', null, 'currently-reading', 0, 'other-first', 'a', null),
  (current_setting('test.other_id')::uuid, '3', null, 'read', 0, 'other-finished', 'a', null);

insert into public.read_throughs (user_id, book_id, finished_on)
select user_id, id,
       case when title <> 'owner-undated' then (now() at time zone 'Europe/London')::date end
from public.books
where shelf = 'read'
  and user_id in (current_setting('test.owner_id')::uuid, current_setting('test.other_id')::uuid);

insert into public.unpublished_days (user_id, day)
values (current_setting('test.owner_id')::uuid, (now() at time zone 'Europe/London')::date);

create function pg_temp.published_reading() returns text language sql as $$
  select string_agg(title, ', ' order by position) from published.currently_reading
$$;

create function pg_temp.published_wanted() returns text language sql as $$
  select string_agg(format('%s/%s', title, coalesce(goodreads_book_id, 'no id')), ', ' order by position)
  from published.want_to_read
$$;

create function pg_temp.published_finished() returns text language sql as $$
  select string_agg(format('%s/%s/%s', title,
      case finished_on when (now() at time zone 'Europe/London')::date then 'today'
        else coalesce(finished_on::text, 'unknown') end,
      coalesce(goodreads_book_id, 'no id')), ', ' order by title)
  from published.finished_books
$$;

set local role anon;
do $$
begin
  if pg_temp.published_reading() is distinct from 'owner-first, owner-second' then
    raise exception 'anon does not see exactly the books the published owner is reading: %',
      pg_temp.published_reading();
  end if;
  if pg_temp.published_finished() is distinct from
     'owner-today/today/77, owner-undated/unknown/no id' then
    raise exception 'anon does not see exactly the books the published owner has finished: %',
      pg_temp.published_finished();
  end if;
  if pg_temp.published_wanted() is distinct from
     'owner-wanted-first/88, owner-wanted-second/no id' then
    raise exception 'anon does not see exactly the books the published owner wants to read: %',
      pg_temp.published_wanted();
  end if;
end
$$;
set local role postgres;

delete from publishing.published_owner;
set local role anon;
do $$
begin
  if pg_temp.published_reading() is not null or pg_temp.published_finished() is not null
     or pg_temp.published_wanted() is not null then
    raise exception 'books are published with no published owner set';
  end if;
end
$$;
set local role postgres;

rollback;

select 'published views verification passed' as result;
