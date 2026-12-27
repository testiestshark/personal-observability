\set ON_ERROR_STOP on

-- Verifies public.unpublished_days (#178): only its owner can read or change it. Its
-- effect on the published views is checked by scripts/verify-published-views.sql.
-- Run against a Supabase database, local or hosted:
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f scripts/verify-unpublished-days-rls.sql
-- For hosted, see docs/ARCHITECTURE.md, Roles and ownership policy.
-- It creates its own two users and rolls everything back, so it leaves nothing behind.

begin;

do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.unpublished_days'::regclass) then
    raise exception 'unpublished_days does not have row level security enabled';
  end if;
  if (select array_agg(cmd order by cmd) from pg_policies
        where schemaname = 'public' and tablename = 'unpublished_days'
          and permissive = 'PERMISSIVE')
     is distinct from array['DELETE', 'INSERT', 'SELECT', 'UPDATE'] then
    raise exception 'unpublished_days does not have one ownership policy for each of the four verbs';
  end if;
end
$$;

select set_config('test.owner_id', gen_random_uuid()::text, true),
       set_config('test.other_id', gen_random_uuid()::text, true);

insert into auth.users (id)
values (current_setting('test.owner_id')::uuid),
       (current_setting('test.other_id')::uuid);

set local role authenticated;

do $$
declare
  owner_id uuid := current_setting('test.owner_id')::uuid;
  other_id uuid := current_setting('test.other_id')::uuid;
  affected integer;
begin
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', owner_id, 'role', 'authenticated')::text,
    true
  );

  insert into public.unpublished_days (user_id, day) values (owner_id, '1900-01-01');
  -- What the app sends: hiding a hidden day again is not an error.
  insert into public.unpublished_days (user_id, day) values (owner_id, '1900-01-01')
  on conflict (user_id, day) do nothing;
  if (select count(*) from public.unpublished_days) <> 1 then
    raise exception 'the owner does not see exactly their one unpublished day';
  end if;

  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', other_id, 'role', 'authenticated')::text,
    true
  );

  if exists (select 1 from public.unpublished_days) then
    raise exception 'second user can read the owner''s unpublished days';
  end if;
  update public.unpublished_days set day = '1900-01-02';
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'second user can update the owner''s unpublished days';
  end if;
  delete from public.unpublished_days;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'second user can delete the owner''s unpublished days';
  end if;
  begin
    insert into public.unpublished_days (user_id, day) values (owner_id, '1900-01-03');
    raise exception 'second user can insert an unpublished day for the owner';
  exception
    when insufficient_privilege then null;
  end;

  -- The second user can hide a day of their own, but not hand it to the owner.
  insert into public.unpublished_days (user_id, day) values (other_id, '1900-01-01');
  begin
    update public.unpublished_days set user_id = owner_id, day = '1900-01-04';
    raise exception 'second user can give an unpublished day to the owner';
  exception
    when insufficient_privilege then null;
  end;

  -- The owner can still republish.
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', owner_id, 'role', 'authenticated')::text,
    true
  );
  delete from public.unpublished_days where day = '1900-01-01';
  get diagnostics affected = row_count;
  if affected <> 1 then
    raise exception 'the owner could not republish their day';
  end if;
end
$$;

-- An anonymous request is refused outright, not shown an empty table.
set local role anon;

do $$
begin
  begin
    perform count(*) from public.unpublished_days;
    raise exception 'anon can read unpublished_days';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

rollback;

select 'public.unpublished_days verification passed' as result;
