\set ON_ERROR_STOP on

-- Verifies public.daily_nutrition and receive_nutrition (#238, ADR 0003): only the owner can
-- read or change their nutrition, `anon` can reach the function and nothing behind it, and
-- the function stores, replaces and refuses days as docs/integrations/NUTRITION.md says.
-- Run against a Supabase database, local or hosted:
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f scripts/verify-nutrition.sql
-- For hosted, see docs/ARCHITECTURE.md, Roles and ownership policy.
-- It creates its own two users and token and rolls everything back, so it leaves nothing
-- behind and the real token keeps working.

begin;

do $$
declare
  receive constant regprocedure := 'public.receive_nutrition(text, jsonb)';
begin
  if not (select relrowsecurity from pg_class where oid = 'public.daily_nutrition'::regclass) then
    raise exception 'daily_nutrition does not have row level security enabled';
  end if;
  if (select array_agg(cmd order by cmd) from pg_policies
        where schemaname = 'public' and tablename = 'daily_nutrition' and permissive = 'PERMISSIVE')
     is distinct from array['DELETE', 'INSERT', 'SELECT', 'UPDATE'] then
    raise exception 'daily_nutrition does not have one ownership policy for each of the four verbs';
  end if;
  if has_table_privilege('anon', 'public.daily_nutrition', 'select, insert, update, delete') then
    raise exception 'anon can reach daily_nutrition';
  end if;
  if has_schema_privilege('anon', 'ingestion', 'usage')
     or has_schema_privilege('authenticated', 'ingestion', 'usage')
     or has_table_privilege('anon', 'ingestion.nutrition_token', 'select, insert, update, delete')
     or has_table_privilege('authenticated', 'ingestion.nutrition_token', 'select, insert, update, delete') then
    raise exception 'an API role can reach the token';
  end if;
  if not has_function_privilege('anon', receive, 'execute')
     or has_function_privilege('authenticated', receive, 'execute') then
    raise exception 'receive_nutrition is not run by anon alone';
  end if;
  if not (select prosecdef and proconfig @> array['search_path=""'] from pg_proc where oid = receive) then
    raise exception 'receive_nutrition does not run as its owner with an empty search_path';
  end if;
end
$$;

select set_config('test.owner_id', gen_random_uuid()::text, true),
       set_config('test.other_id', gen_random_uuid()::text, true),
       set_config('test.today', (now() at time zone 'Europe/London')::date::text, true);

insert into auth.users (id)
values (current_setting('test.owner_id')::uuid),
       (current_setting('test.other_id')::uuid);

delete from ingestion.nutrition_token;

create function pg_temp.expect(what text, actual text, expected text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception '%: expected %, found %', what, expected, actual;
  end if;
end
$$;

-- The Local day `ago` days before today.
create function pg_temp.day(ago integer) returns text language sql as $$
  select (current_setting('test.today')::date - ago)::text
$$;

-- One day as the phone sends it.
create function pg_temp.entry(
  day text, calories numeric default 2000, protein numeric default 150,
  carbohydrates numeric default 200, fat numeric default 60)
returns jsonb language sql as $$
  select jsonb_build_object('day', day, 'calories_kcal', calories, 'protein_g', protein,
    'carbohydrates_g', carbohydrates, 'fat_g', fat)
$$;

-- What the function answers `anon`: "stored N" or its reason.
create function pg_temp.send(token text, days jsonb) returns text language plpgsql as $$
declare
  answer jsonb;
begin
  set local role anon;
  answer := public.receive_nutrition(token, days);
  set local role postgres;
  if (answer ->> 'ok')::boolean then
    return 'stored ' || (answer ->> 'stored');
  end if;
  return answer ->> 'reason';
end
$$;

-- Every stored day of either test user, as "days ago=kcal/protein/carbohydrates/fat".
create function pg_temp.stored() returns text language sql as $$
  select coalesce(string_agg(
    format('%s%s=%s/%s/%s/%s',
      case when user_id = current_setting('test.owner_id')::uuid then '' else 'OTHER ' end,
      current_setting('test.today')::date - day, calories_kcal, protein_g, carbohydrates_g, fat_g),
    ', ' order by day desc), 'none')
  from public.daily_nutrition
  where user_id in (current_setting('test.owner_id')::uuid, current_setting('test.other_id')::uuid)
$$;

do $$
declare
  good constant text := 'test-token-one';
  one_day constant jsonb := jsonb_build_array(pg_temp.entry(pg_temp.day(0)));
  furthest_ahead constant date := (now() at time zone 'UTC' + interval '14 hours')::date;
  bad record;
begin
  -- With no token made, nothing is let in.
  perform pg_temp.expect('no token made', pg_temp.send(good, one_day), 'token');
  perform pg_temp.expect('no token made, null sent', pg_temp.send(null, one_day), 'token');

  insert into ingestion.nutrition_token (user_id, token_hash)
  values (current_setting('test.owner_id')::uuid, sha256(convert_to(good, 'UTF8')));

  -- Several days, rounded to whole kcal and grams. A day of 0 is a value.
  perform pg_temp.expect('two days',
    pg_temp.send(good, jsonb_build_array(
      pg_temp.entry(pg_temp.day(0), 1834.5, 120.4, 201.6, 0),
      pg_temp.entry(pg_temp.day(2), 0, 0, 0, 0))), 'stored 2');
  perform pg_temp.expect('two days stored', pg_temp.stored(), '0=1835/120/202/0, 2=0/0/0/0');

  -- Sent again, a day is replaced whole, and one not sent is left alone.
  update public.daily_nutrition set received_at = '2000-01-01';
  perform pg_temp.expect('a day again',
    pg_temp.send(good, jsonb_build_array(
      pg_temp.entry(pg_temp.day(0), 900, 50, 80, 30), pg_temp.entry(pg_temp.day(1)))), 'stored 2');
  perform pg_temp.expect('a day replaced', pg_temp.stored(),
    '0=900/50/80/30, 1=2000/150/200/60, 2=0/0/0/0');
  perform pg_temp.expect('when each day was last received',
    (select string_agg((received_at = now())::text, ', ' order by day desc)
     from public.daily_nutrition where user_id = current_setting('test.owner_id')::uuid),
    'true, true, false');

  -- The edges of what is let in: 7 days old, the largest values, and the day it already is
  -- somewhere ahead of London.
  delete from public.daily_nutrition where user_id = current_setting('test.owner_id')::uuid;
  perform pg_temp.expect('the edges',
    pg_temp.send(good, jsonb_build_array(pg_temp.entry(pg_temp.day(7), 15000, 1000, 2000, 1000))),
    'stored 1');
  perform pg_temp.expect('the day furthest ahead',
    pg_temp.send(good, jsonb_build_array(pg_temp.entry(furthest_ahead::text))), 'stored 1');
  delete from public.daily_nutrition
  where user_id = current_setting('test.owner_id')::uuid and day = furthest_ahead;

  -- Each of these is refused, and stores nothing even with a good day in front of it.
  for bad in
    select * from (values
      ('a wrong token', 'test-token-two', one_day, 'token'),
      ('an empty token', '', one_day, 'token'),
      ('a missing token', null, one_day, 'token'),
      ('the hash for a token', encode(sha256(convert_to(good, 'UTF8')), 'hex'), one_day, 'token'),
      ('8 days old', good, one_day || pg_temp.entry(pg_temp.day(8)), 'day'),
      ('the future', good, one_day || pg_temp.entry((furthest_ahead + 1)::text), 'day'),
      ('no such date', good, one_day || pg_temp.entry('2026-02-30'), 'day'),
      ('a date and time', good, one_day || pg_temp.entry(pg_temp.day(1) || 'T10:00:00Z'), 'day'),
      ('a word for a day', good, one_day || pg_temp.entry('yesterday'), 'day'),
      ('no day', good, one_day || (pg_temp.entry(pg_temp.day(1)) - 'day'), 'day'),
      ('a day twice', good, one_day || one_day, 'day'),
      ('negative calories', good, one_day || pg_temp.entry(pg_temp.day(1), calories => -0.1), 'value'),
      ('negative protein', good, one_day || pg_temp.entry(pg_temp.day(1), protein => -1), 'value'),
      ('negative carbohydrates', good, one_day || pg_temp.entry(pg_temp.day(1), carbohydrates => -1), 'value'),
      ('negative fat', good, one_day || pg_temp.entry(pg_temp.day(1), fat => -1), 'value'),
      ('large calories', good, one_day || pg_temp.entry(pg_temp.day(1), calories => 15000.1), 'value'),
      ('large protein', good, one_day || pg_temp.entry(pg_temp.day(1), protein => 1001), 'value'),
      ('large carbohydrates', good, one_day || pg_temp.entry(pg_temp.day(1), carbohydrates => 2001), 'value'),
      ('large fat', good, one_day || pg_temp.entry(pg_temp.day(1), fat => 1001), 'value'),
      ('a huge number', good, one_day || pg_temp.entry(pg_temp.day(1), fat => 1e300), 'value'),
      ('a null value', good, one_day || pg_temp.entry(pg_temp.day(1), fat => null), 'value'),
      ('a value missing', good, one_day || (pg_temp.entry(pg_temp.day(1)) - 'fat_g'), 'value'),
      ('a value as text', good, one_day || (pg_temp.entry(pg_temp.day(1)) || '{"fat_g": "60"}'), 'value'),
      ('an entry that is not an object', good, one_day || '7'::jsonb, 'days'),
      ('no days', good, '[]', 'days'),
      ('days that are not a list', good, '{}', 'days'),
      ('null days', good, null, 'days'),
      ('a JSON null for days', good, 'null', 'days'),
      ('more days than can be let in', good,
       (select jsonb_agg(pg_temp.entry(pg_temp.day(0))) from generate_series(1, 11)), 'days')
    ) as cases (what, token, days, reason)
  loop
    perform pg_temp.expect(bad.what, pg_temp.send(bad.token, bad.days), bad.reason);
    perform pg_temp.expect(bad.what || ', stored', pg_temp.stored(), '7=15000/1000/2000/1000');
  end loop;

  -- One token at a time: a new one shuts the old one out.
  begin
    insert into ingestion.nutrition_token (user_id, token_hash)
    values (current_setting('test.owner_id')::uuid, sha256('test-token-two'));
    raise exception 'a second token was accepted';
  exception
    when unique_violation then null;
  end;
  update ingestion.nutrition_token set token_hash = sha256('test-token-two');
  perform pg_temp.expect('the old token', pg_temp.send(good, one_day), 'token');
  perform pg_temp.expect('the new token', pg_temp.send('test-token-two', one_day), 'stored 1');
end
$$;

-- `anon` reaches the function and nothing behind it.
set local role anon;
do $$
declare
  statement text;
begin
  foreach statement in array array[
    'select 1 from public.daily_nutrition',
    'delete from public.daily_nutrition',
    'select 1 from ingestion.nutrition_token'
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

-- Ownership of the table itself.
set local role authenticated;
do $$
declare
  owner_id uuid := current_setting('test.owner_id')::uuid;
  other_id uuid := current_setting('test.other_id')::uuid;
  affected integer;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', other_id, 'role', 'authenticated')::text, true);

  if exists (select 1 from public.daily_nutrition) then
    raise exception 'second user can read the owner''s nutrition';
  end if;
  update public.daily_nutrition set fat_g = 1 where user_id = owner_id;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'second user can update the owner''s nutrition';
  end if;
  delete from public.daily_nutrition where user_id = owner_id;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'second user can delete the owner''s nutrition';
  end if;
  begin
    insert into public.daily_nutrition (user_id, day, calories_kcal, protein_g, carbohydrates_g, fat_g)
    values (owner_id, '1900-01-01', 1, 1, 1, 1);
    raise exception 'second user can insert a row owned by the first user';
  exception
    when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims',
    json_build_object('sub', owner_id, 'role', 'authenticated')::text, true);
  if (select count(*) from public.daily_nutrition) <> 2 then
    raise exception 'owner cannot read exactly their own nutrition';
  end if;
end
$$;

rollback;

select 'nutrition verification passed' as result;
