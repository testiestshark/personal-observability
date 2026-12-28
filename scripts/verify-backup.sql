\set ON_ERROR_STOP on

-- Verifies the backup function and its key (#255, ADR 0004): no API role can reach the key,
-- `anon` cannot run the function, and a signed-in user gets only their own rows, encrypted,
-- with a row count per table. That works without the authenticator code, while reading weight
-- and unpublished days directly is still refused.
-- Run against a Supabase database, local or hosted:
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f scripts/verify-backup.sql
-- For hosted, see docs/ARCHITECTURE.md, Roles and ownership policy.
-- It creates its own two users and key and rolls everything back, so it leaves nothing behind
-- and the real key stays in place.

begin;

do $$
declare
  backup constant regprocedure := 'public.create_backup()';
  api_role text;
begin
  foreach api_role in array array['anon', 'authenticated', 'service_role']
  loop
    if has_schema_privilege(api_role, 'backup', 'usage')
       or has_schema_privilege(api_role, 'backup', 'create')
       or has_table_privilege(api_role, 'backup.public_key',
            'select, insert, update, delete, truncate, references, trigger, maintain')
       or has_any_column_privilege(api_role, 'backup.public_key',
            'select, insert, update, references') then
      raise exception '% can reach the backup key', api_role;
    end if;
  end loop;
  if not (select relrowsecurity from pg_class where oid = 'backup.public_key'::regclass) then
    raise exception 'the backup key does not have row level security enabled';
  end if;

  if has_function_privilege('anon', backup, 'execute')
     or has_function_privilege('service_role', backup, 'execute')
     or not has_function_privilege('authenticated', backup, 'execute') then
    raise exception 'create_backup is not run by authenticated alone';
  end if;
  if not (select prosecdef and proconfig @> array['search_path=""'] from pg_proc where oid = backup) then
    raise exception 'create_backup does not run as its owner with an empty search_path';
  end if;
end
$$;

select set_config('test.owner_id', gen_random_uuid()::text, true),
       set_config('test.other_id', gen_random_uuid()::text, true);

insert into auth.users (id)
values (current_setting('test.owner_id')::uuid),
       (current_setting('test.other_id')::uuid);

-- The owner has an authenticator, so a password alone opens neither weight nor unpublished days.
insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at)
values (gen_random_uuid(), current_setting('test.owner_id')::uuid, 'totp', 'verified', now(), now());

insert into public.weight_entries (user_id, weight_kg, entered_unit, recorded_at)
values (current_setting('test.owner_id')::uuid, 80.125, 'st', '1900-01-01 12:00:00.123456+00'),
       (current_setting('test.owner_id')::uuid, 81, 'kg', '1900-01-02 12:00+00'),
       (current_setting('test.other_id')::uuid, 99, 'kg', '1900-01-01 12:00+00');
insert into public.unpublished_days (user_id, day)
values (current_setting('test.owner_id')::uuid, '1900-01-02'),
       (current_setting('test.other_id')::uuid, '1900-01-03');
insert into public.daily_nutrition
  (user_id, day, calories_kcal, protein_g, carbohydrates_g, fat_g)
values (current_setting('test.owner_id')::uuid, '1900-01-01', 2000, 150, 200, 60),
       (current_setting('test.other_id')::uuid, '1900-01-01', 2999, 150, 200, 60);
insert into public.books (user_id, goodreads_review_id, shelf, position, title, author)
values (current_setting('test.owner_id')::uuid, 'test-1', 'read', 0, U&'T\00EDtle \201Cone\201D \66F8', 'An author'),
       (current_setting('test.owner_id')::uuid, 'test-2', 'to-read', 0, 'Title two', 'An author'),
       (current_setting('test.other_id')::uuid, 'test-1', 'read', 0, 'Not the owner''s', 'An author');
insert into public.read_throughs (user_id, book_id, finished_on)
select user_id, id, '1900-01-01' from public.books where goodreads_review_id = 'test-1'
  and user_id in (current_setting('test.owner_id')::uuid, current_setting('test.other_id')::uuid);

create function pg_temp.sign_in(user_id text, aal text) returns void
language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', user_id, 'role', 'authenticated', 'aal', aal)::text,
    true
  );
$$;

-- Raises unless create_backup fails for the current session with the given error.
create function pg_temp.expect_refusal(who text, expected_state text) returns void
language plpgsql as $$
begin
  begin
    perform public.create_backup();
  exception
    when others then
      if sqlstate <> expected_state then
        raise exception '%: expected error %, found %', who, expected_state, sqlstate;
      end if;
      return;
  end;
  raise exception '% can make a backup', who;
end
$$;

-- With no key there is no backup, rather than one anybody can read.
delete from backup.public_key;
select pg_temp.sign_in(current_setting('test.owner_id'), 'aal2');
set local role authenticated;
select pg_temp.expect_refusal('a database with no key', '55000');
reset role;

-- A key pair made for this test. The private half is here on purpose: it opens nothing else.
insert into backup.public_key (key) values (decode('
  mQENBGsyPi4BCACfFlcT80LbtmG+bLSIFOjmYx2LP7CcQ003mGtRz++sdE70xjLMX2O2GAj+Ze3k+FEMICJyXQomC7NjMIMn
  B0fTbEo0vHipBcS2prd/KwoWY+0jZOrZP6Lre2j8rhN/o3f/DA0QW9Rpa0YfvrtJgPLZDS5NMM3zcxsmvsj4gamR9ZOq9um1
  0wtiyOhXMKhZ9uSSw1iBH/0wZlM4p7Va8E3Dg4PrLsSbhavXz5W+ZNzp01WivHndHuvhVDLWVldBTkUUnS+WI3s+K6Eb4foB
  HSl3YCwSx/8R0wYiLVrO2o0Pc3fuU0iUIPYT2oMRq3c1sLTgl85s7PvyLdjARQtcevLpABEBAAG0CFRlc3Qga2V5iQFOBBMB
  CgA4FiEEWuV3L2XTBdZo1N95u8fj3kWc8bcFAmsyPi4CGwMFCwkIBwIGFQoJCAsCBBYCAwECHgECF4AACgkQu8fj3kWc8bcl
  jggAgDQJwirJgjK62TFWSQe3TPMpyKv44PyiBmFXWv/PouEVcWX1/GPWDQkJlA4JZZbucFEgWU/uB31/FECd1UlCgRmVDzKp
  aeE/V1oU3q0CgnVlWCZnimxueqI9ppO5wgd8ZNre79g2LemWr67D+AcGjko1SsbXcrpoov86+mQFWnPwK2Ir9ytIXyOcY/qo
  0Ok2xls/3vUMjPfouTIxKpeqUkc2LpPtDDPyYrqYinf9NDMt4xBW9YsOEiCtOqk7GYrYSsyoGfLIYrz86W5R36uCsRp+9Prj
  44hKjlUebfuXesIaZ/35/ovDEUV0Oogyp9SZcslhbP46cHjIh/SL4Y+RJLkBDQRrMj4uAQgA6K6faCmsPzs0K9R5ibXdst3w
  VYAa04IIJmTmLroTG6whjvQ4lLQ66itiqHIQAbWOpCw9OaTsbKUftCe/w/x+fJyvAPltbbHGaLote2q2u+Om66nryVmdbGn9
  KPL9K/t/OZeo4tqWdugUyPcnfsNfjeyKOrqHBeGmIUxtoklMknIYlfGYaKgw0RcHrNSQ02J2yi02Xd05RSs/mQEFWucP2JdM
  sO2TlQWB+hkTfQl4sObTnFbQK+ZS+7QKlaAxlkkkS73zsYl/hU2myK/Dr2NtPe+dA+iqAipFwk18M+2kre4JPK/CPHTKEKqf
  BGDVOmnZRVmaiJM3xn0xBsiiMQH4uwARAQABiQE2BBgBCgAgFiEEWuV3L2XTBdZo1N95u8fj3kWc8bcFAmsyPi4CGwwACgkQ
  u8fj3kWc8beF5QgAhLfH1Og0cxG9qWZlFxfzbd8Nlu1zIhgIByR8cycIeyKDepWaxmeCViWicSE+VveAzRXFPnPZH/Z2z1yz
  Y7lGhnTiZzBQ3XhosWc3FNQdP5EEJBS4fMRzqthHlBx+w1AxvI59L+LXCBgwR4Y0gaDyuO5gr+gYyhy3IaRTTeZItGWOcbDH
  JqREudNXjIqdMVGD1kcEEf9kOZs+GUhgBXBCbvVzQxWGHc1G2Hjat+ZvYil2QGGlVwRqrdSZP0jGoca9CzpZq6XE/U/Umrhx
  v0AXMf5T2l83gmNzfgZ5bYFQUxh9o+8LPU5rT7vlnuzFnTF3p1ZFmnKR0UbtA04XDnE2aQ==
', 'base64'));
select set_config('test.private_key', '
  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
', true);

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select pg_temp.expect_refusal('anon', '42501');
reset role;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
select pg_temp.expect_refusal('a session with no user', '42501');

-- A password-only session: nothing directly, but a backup it cannot read.
select pg_temp.sign_in(current_setting('test.owner_id'), 'aal1');
do $$
declare
  statement text;
begin
  if exists (select 1 from public.weight_entries)
     or exists (select 1 from public.unpublished_days) then
    raise exception 'a password-only session can read the guarded tables';
  end if;
  foreach statement in array array[
    'select key from backup.public_key',
    'insert into backup.public_key (key) values (''\x00'')',
    'update backup.public_key set key = ''\x00''',
    'delete from backup.public_key'
  ]
  loop
    begin
      execute statement;
      raise exception 'a signed-in user can run: %', statement;
    exception
      when insufficient_privilege then null;
    end;
  end loop;
end
$$;
select set_config('test.answer', public.create_backup()::text, true);
reset role;

do $$
declare
  answer constant jsonb := current_setting('test.answer')::jsonb;
  owner_id constant uuid := current_setting('test.owner_id')::uuid;
  contents jsonb;
  table_name text;
  expected jsonb;
  columns text[];
begin
  if (select array_agg(k order by k) from jsonb_object_keys(answer) as k)
     is distinct from array['backup', 'rows'] then
    raise exception 'the answer holds more than a backup and row counts';
  end if;
  if answer -> 'rows' is distinct from
     '{"weight_entries": 2, "unpublished_days": 1, "daily_nutrition": 1, "books": 2, "read_throughs": 1}' then
    raise exception 'the row counts are wrong: %', answer -> 'rows';
  end if;
  -- The whole text, so that nothing readable can sit in a header or after the end.
  if answer ->> 'backup' !~
     '\A-----BEGIN PGP MESSAGE-----\n\n[A-Za-z0-9+/=\n]+\n-----END PGP MESSAGE-----\n\Z' then
    raise exception 'the backup is not one encrypted message and nothing else';
  end if;

  contents := convert_from(extensions.pgp_pub_decrypt_bytea(
    extensions.dearmor(answer ->> 'backup'),
    decode(current_setting('test.private_key'), 'base64')
  ), 'UTF8')::jsonb;
  if contents -> 'format' is distinct from '1' then
    raise exception 'the backup does not say which format it is';
  end if;
  if (select array_agg(k order by k) from jsonb_object_keys(contents -> 'tables') as k)
     is distinct from (select array_agg(k order by k) from jsonb_object_keys(answer -> 'rows') as k) then
    raise exception 'the backup and the counts name different tables';
  end if;

  for table_name in select jsonb_object_keys(contents -> 'tables')
  loop
    -- Exactly the owner's rows, with the values unchanged.
    execute format(
      'select jsonb_agg(to_jsonb(t) order by to_jsonb(t)) from public.%I as t where user_id = $1',
      table_name
    ) into expected using owner_id;
    if (select jsonb_agg(r order by r) from jsonb_array_elements(contents -> 'tables' -> table_name) as r)
       is distinct from expected then
      raise exception 'the backup of % is not the owner''s rows', table_name;
    end if;
    -- Every column the table has.
    select array_agg(attname::text order by attname::text) into columns
    from pg_attribute
    where attrelid = format('public.%I', table_name)::regclass and attnum > 0 and not attisdropped;
    if (select array_agg(k order by k) from jsonb_object_keys(contents -> 'tables' -> table_name -> 0) as k)
       is distinct from columns then
      raise exception 'the backup of % lacks a column', table_name;
    end if;
  end loop;
end
$$;

rollback;

select 'backup verification passed' as result;
