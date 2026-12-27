\set ON_ERROR_STOP on

-- Verifies the second factor rule on weight entries and unpublished days (#213): once an
-- account has a confirmed authenticator, only a session that passed the code step can
-- read or change its rows. An account without one, and the public site, are unaffected.
-- Run against a Supabase database, local or hosted:
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f scripts/verify-second-factor-rls.sql
-- For hosted, see docs/ARCHITECTURE.md, Roles and ownership policy.
-- It creates its own two users and rolls everything back, so it leaves nothing behind.

begin;

-- The rule sits on top of the ownership policies, on these two tables and no others: the
-- sync workers sign in with a password only, so on their tables it would stop them.
do $$
declare
  guarded text;
begin
  select string_agg(format('%I.%I %s', schemaname, tablename, cmd), ', ' order by tablename)
  into guarded
  from pg_policies
  where permissive = 'RESTRICTIVE' and schemaname in ('public', 'weather');
  if guarded is distinct from 'public.unpublished_days ALL, public.weight_entries ALL' then
    raise exception 'the second factor rule is not on exactly the two tables: %', guarded;
  end if;

  if has_function_privilege('anon', 'private.second_factor_satisfied()', 'EXECUTE')
     or has_schema_privilege('anon', 'private', 'USAGE') then
    raise exception 'anon can reach the second factor function';
  end if;
end
$$;

select set_config('test.owner_id', gen_random_uuid()::text, true),
       set_config('test.other_id', gen_random_uuid()::text, true);

insert into auth.users (id)
values (current_setting('test.owner_id')::uuid),
       (current_setting('test.other_id')::uuid);

insert into public.weight_entries (user_id, weight_kg, entered_unit, recorded_at)
values (current_setting('test.owner_id')::uuid, 80, 'kg', '1900-01-01 12:00+00');
insert into public.unpublished_days (user_id, day)
values (current_setting('test.owner_id')::uuid, '1900-01-02');

-- Acts as a signed-in user. `aal` is what Supabase records in the token: aal1 for a
-- password alone, aal2 once a code followed.
create function pg_temp.sign_in(user_id text, aal text) returns void
language sql as $$
  select set_config(
    'request.jwt.claims',
    json_strip_nulls(
      json_build_object('sub', user_id, 'role', 'authenticated', 'aal', aal)
    )::text,
    true
  );
$$;

-- Raises unless the current session can do all four things to its own rows in both tables.
create function pg_temp.expect_full_access(who text) returns void
language plpgsql as $$
declare
  affected integer;
begin
  if (select count(*) from public.weight_entries) <> 1
     or (select count(*) from public.unpublished_days) <> 1 then
    raise exception '% cannot read their rows', who;
  end if;
  insert into public.weight_entries (user_id, weight_kg, entered_unit, recorded_at)
  values (auth.uid(), 81, 'kg', '1900-01-03 12:00+00');
  insert into public.unpublished_days (user_id, day) values (auth.uid(), '1900-01-03');
  update public.weight_entries set weight_kg = 82 where recorded_at = '1900-01-03 12:00+00';
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception '% cannot update weight', who; end if;
  update public.unpublished_days set day = '1900-01-04' where day = '1900-01-03';
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception '% cannot update unpublished days', who; end if;
  delete from public.weight_entries where recorded_at = '1900-01-03 12:00+00';
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception '% cannot delete weight', who; end if;
  delete from public.unpublished_days where day = '1900-01-04';
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception '% cannot delete unpublished days', who; end if;
end
$$;

-- Raises if the current session can do any of them.
create function pg_temp.expect_no_access(who text) returns void
language plpgsql as $$
declare
  affected integer;
begin
  if exists (select 1 from public.weight_entries)
     or exists (select 1 from public.unpublished_days) then
    raise exception '% can read', who;
  end if;
  begin
    insert into public.weight_entries (user_id, weight_kg, entered_unit, recorded_at)
    values (auth.uid(), 81, 'kg', '1900-01-03 12:00+00');
    raise exception '% can insert weight', who;
  exception
    when insufficient_privilege then null;
  end;
  begin
    insert into public.unpublished_days (user_id, day) values (auth.uid(), '1900-01-03');
    raise exception '% can insert an unpublished day', who;
  exception
    when insufficient_privilege then null;
  end;
  -- No WHERE: one that reads a column would also be held back by the read rule.
  update public.weight_entries set weight_kg = 82;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception '% can update weight', who; end if;
  update public.unpublished_days set day = '1900-01-04';
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception '% can update unpublished days', who; end if;
  delete from public.weight_entries;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception '% can delete weight', who; end if;
  delete from public.unpublished_days;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception '% can delete unpublished days', who; end if;
end
$$;

-- No authenticator: a password is enough.
set local role authenticated;
select pg_temp.sign_in(current_setting('test.owner_id'), 'aal1');
select pg_temp.expect_full_access('an account with no authenticator');
reset role;

-- Setting one up does not count until its first code is accepted.
insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at)
values (gen_random_uuid(), current_setting('test.owner_id')::uuid, 'totp', 'unverified', now(), now());
set local role authenticated;
select pg_temp.expect_full_access('an account with an unconfirmed authenticator');
reset role;

update auth.mfa_factors set status = 'verified'
where user_id = current_setting('test.owner_id')::uuid;
set local role authenticated;
select pg_temp.expect_no_access('a password-only session');
select pg_temp.sign_in(current_setting('test.owner_id'), null);
select pg_temp.expect_no_access('a session that does not say how it signed in');
select pg_temp.sign_in(current_setting('test.owner_id'), 'aal2');
select pg_temp.expect_full_access('a session that passed the code step');

-- Ownership still applies: a code on one account opens nothing of another's.
select pg_temp.sign_in(current_setting('test.other_id'), 'aal2');
do $$
declare
  affected integer;
begin
  if exists (select 1 from public.weight_entries)
     or exists (select 1 from public.unpublished_days) then
    raise exception 'a second user can read the owner''s rows';
  end if;
  update public.weight_entries set weight_kg = 82;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'a second user can update the owner''s weight'; end if;
  update public.unpublished_days set day = '1900-01-04';
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'a second user can move the owner''s days'; end if;
  delete from public.weight_entries;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'a second user can delete the owner''s weight'; end if;
  delete from public.unpublished_days;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'a second user can republish the owner''s days'; end if;
  begin
    insert into public.weight_entries (user_id, weight_kg, entered_unit, recorded_at)
    values (current_setting('test.owner_id')::uuid, 81, 'kg', '1900-01-03 12:00+00');
    raise exception 'a second user can insert weight for the owner';
  exception
    when insufficient_privilege then null;
  end;
  begin
    insert into public.unpublished_days (user_id, day)
    values (current_setting('test.owner_id')::uuid, '1900-01-03');
    raise exception 'a second user can hide a day for the owner';
  exception
    when insufficient_privilege then null;
  end;
end
$$;
reset role;

-- The public site still shows the owner's weight, and still leaves out a hidden day.
insert into publishing.published_owner (user_id)
values (current_setting('test.owner_id')::uuid)
on conflict (singleton) do update set user_id = excluded.user_id;
insert into public.weight_entries (user_id, weight_kg, entered_unit, recorded_at)
values (current_setting('test.owner_id')::uuid, 90, 'kg', '1900-01-02 12:00+00');

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$
begin
  if (select array_agg(day order by day) from published.daily_health where weight_kg is not null)
     is distinct from array['1900-01-01'::date] then
    raise exception 'the published weight is not the owner''s one published day';
  end if;
end
$$;

rollback;

select 'second factor verification passed' as result;
