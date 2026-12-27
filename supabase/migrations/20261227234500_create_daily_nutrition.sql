-- Nutrition totals from the owner's phone (#238, ADR 0003). The phone has no signed-in user:
-- it sends a secret token, and one function checks it and stores the days it came with.

create table public.daily_nutrition (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  calories_kcal integer not null,
  protein_g integer not null,
  carbohydrates_g integer not null,
  fat_g integer not null,
  -- When the phone last sent this day. The latest of them is when nutrition was last received.
  received_at timestamptz not null default now(),

  primary key (user_id, day),
  -- The upper limits are far above any real day. receive_nutrition checks the same ones, so
  -- that it can say what is wrong.
  constraint daily_nutrition_calories_plausible check (calories_kcal between 0 and 15000),
  constraint daily_nutrition_protein_plausible check (protein_g between 0 and 1000),
  constraint daily_nutrition_carbohydrates_plausible check (carbohydrates_g between 0 and 2000),
  constraint daily_nutrition_fat_plausible check (fat_g between 0 and 1000)
);

-- No separate user_id index: the primary key (user_id, day) already leads with it.

alter table public.daily_nutrition enable row level security;
revoke all on public.daily_nutrition from public, anon, authenticated;
grant select, insert, update, delete on public.daily_nutrition to authenticated;

create policy "Users can read their own nutrition"
  on public.daily_nutrition for select
  to authenticated
  using (user_id = auth.uid());

create policy "Users can insert their own nutrition"
  on public.daily_nutrition for insert
  to authenticated
  with check (user_id = auth.uid());

create policy "Users can update their own nutrition"
  on public.daily_nutrition for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "Users can delete their own nutrition"
  on public.daily_nutrition for delete
  to authenticated
  using (user_id = auth.uid());

-- The token's hash, and whose nutrition it lets in. Like `publishing`, the schema is not
-- exposed to the API and no API role can use it: only the function below reads it.
create schema ingestion;
revoke all on schema ingestion from public, anon, authenticated;

create table ingestion.nutrition_token (
  -- Always true, so the primary key allows one token at most.
  singleton boolean primary key default true,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- SHA-256 of the token's text. A slow password hash is not needed: the token is 256 random
  -- bits, so it cannot be guessed from its hash.
  token_hash bytea not null,
  created_at timestamptz not null default now(),

  constraint nutrition_token_one_row check (singleton),
  constraint nutrition_token_is_sha256 check (length(token_hash) = 32)
);

alter table ingestion.nutrition_token enable row level security;
revoke all on ingestion.nutrition_token from public, anon, authenticated;

-- Stores each day in p_days for the token's owner, or none of them. p_days is a list of
-- {"day": "YYYY-MM-DD", "calories_kcal": n, "protein_g": n, "carbohydrates_g": n, "fat_g": n}.
--
-- It answers {"ok": true, "stored": n} or {"ok": false, "reason": ..., "message": ...}. A
-- refusal is an answer and not an exception, so that it is not logged as an error. Text that
-- is not valid jsonb fails before this runs, and the log can then quote the token beside it:
-- src/lib/nutrition/receive-nutrition.server.ts never sends any.
--
-- Security definer because `anon` runs it and holds nothing on either table. It can only
-- insert or replace rows in daily_nutrition, for one user, within the days let in here.
create function public.receive_nutrition(p_token text, p_days jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid;
  entry jsonb;
  entry_day text;
  seen text[] := '{}';
  field record;
  -- The oldest day let in: 7 days before the Local day.
  first_day constant date := (now() at time zone 'Europe/London')::date - 7;
  -- The latest: the date where it is furthest ahead, UTC+14. The phone's own date is trusted
  -- when the owner is abroad, and east of London that can be London's tomorrow.
  last_day constant date := (now() at time zone 'UTC' + interval '14 hours')::date;
begin
  select token.user_id into owner_id
  from ingestion.nutrition_token as token
  where token.token_hash = sha256(convert_to(p_token, 'UTF8'));

  if owner_id is null then
    return jsonb_build_object('ok', false, 'reason', 'token',
      'message', 'The token is wrong. It may have been replaced by a newer one.');
  end if;

  if jsonb_typeof(p_days) is distinct from 'array' or jsonb_array_length(p_days) = 0 then
    return jsonb_build_object('ok', false, 'reason', 'days', 'message', 'No days were sent.');
  end if;
  -- More than the distinct days that can be let in, so there is no longer list worth reading.
  if jsonb_array_length(p_days) > 10 then
    return jsonb_build_object('ok', false, 'reason', 'days', 'message', 'Too many days were sent.');
  end if;

  for entry in select value from jsonb_array_elements(p_days)
  loop
    if jsonb_typeof(entry) <> 'object' then
      return jsonb_build_object('ok', false, 'reason', 'days',
        'message', 'Each day must be a dictionary.');
    end if;

    entry_day := entry ->> 'day';
    if entry_day is null or entry_day !~ '^\d{4}-\d{2}-\d{2}$'
       or not pg_input_is_valid(entry_day, 'date') then
      return jsonb_build_object('ok', false, 'reason', 'day',
        'message', 'A day is not a date written as YYYY-MM-DD.');
    end if;
    if entry_day::date < first_day then
      return jsonb_build_object('ok', false, 'reason', 'day',
        'message', entry_day || ' is more than 7 days old.');
    end if;
    if entry_day::date > last_day then
      return jsonb_build_object('ok', false, 'reason', 'day',
        'message', entry_day || ' is in the future.');
    end if;
    if entry_day = any (seen) then
      return jsonb_build_object('ok', false, 'reason', 'day',
        'message', entry_day || ' was sent twice.');
    end if;
    seen := seen || entry_day;

    for field in
      select * from (values
        ('calories_kcal', 15000), ('protein_g', 1000), ('carbohydrates_g', 2000), ('fat_g', 1000)
      ) as fields (name, largest)
    loop
      if jsonb_typeof(entry -> field.name) is distinct from 'number' then
        return jsonb_build_object('ok', false, 'reason', 'value',
          'message', format('%s for %s is missing or is not a number.', field.name, entry_day));
      end if;
      if (entry ->> field.name)::numeric not between 0 and field.largest then
        return jsonb_build_object('ok', false, 'reason', 'value',
          'message', format('%s for %s is not between 0 and %s.', field.name, entry_day, field.largest));
      end if;
    end loop;
  end loop;

  insert into public.daily_nutrition
    (user_id, day, calories_kcal, protein_g, carbohydrates_g, fat_g, received_at)
  select owner_id, (value ->> 'day')::date,
         round((value ->> 'calories_kcal')::numeric), round((value ->> 'protein_g')::numeric),
         round((value ->> 'carbohydrates_g')::numeric), round((value ->> 'fat_g')::numeric), now()
  from jsonb_array_elements(p_days)
  on conflict (user_id, day) do update set
    calories_kcal = excluded.calories_kcal,
    protein_g = excluded.protein_g,
    carbohydrates_g = excluded.carbohydrates_g,
    fat_g = excluded.fat_g,
    received_at = excluded.received_at;

  return jsonb_build_object('ok', true, 'stored', jsonb_array_length(p_days));
end
$$;

revoke all on function public.receive_nutrition(text, jsonb) from public, anon, authenticated;
grant execute on function public.receive_nutrition(text, jsonb) to anon;
