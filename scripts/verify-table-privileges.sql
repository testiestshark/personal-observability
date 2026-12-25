\set ON_ERROR_STOP on

-- Verifies table privileges on every user-owned table (#97, #175): `authenticated` holds
-- exactly SELECT, INSERT, UPDATE and DELETE, `anon` holds nothing, and a new table in
-- `public` does not inherit more than that for `authenticated`.
-- Run against a Supabase database, local or hosted:
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f scripts/verify-table-privileges.sql
-- For hosted, see docs/ARCHITECTURE.md, Roles and ownership policy.
-- Everything is rolled back, so it leaves nothing behind.
--
-- It reads pg_class.relacl, not information_schema.role_table_grants, because the
-- latter does not list MAINTAIN.

begin;

-- Stands in for the next table a migration creates, before its own grants.
create table public.privilege_probe (id integer);

do $$
declare
  problems text;
begin
  with private_tables as (
    select c.oid, c.relkind, c.relacl, c.relowner,
           format('%I.%I', n.nspname, c.relname) as name,
           c.oid = 'public.privilege_probe'::regclass as is_probe
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'weather')
      and c.relkind in ('r', 'p', 'v', 'm', 'f')
  ),
  held as (
    -- Grantee 0 is PUBLIC, which anon and authenticated both inherit from.
    select t.name, t.is_probe,
           case when a.grantee = 0 then 'public' else a.grantee::regrole::text end as grantee,
           a.privilege_type
    from private_tables t
    cross join lateral aclexplode(coalesce(t.relacl, acldefault('r', t.relowner))) a
    union all
    -- Grants on single columns are stored apart from the table's own.
    select format('%s.%I', t.name, c.attname), t.is_probe,
           case when a.grantee = 0 then 'public' else a.grantee::regrole::text end,
           a.privilege_type
    from private_tables t
    join pg_attribute c on c.attrelid = t.oid and c.attacl is not null
    cross join lateral aclexplode(c.attacl) a
  ),
  found as (
    select format('%s: %s holds %s', name, grantee, privilege_type) as problem
    from held
    where (grantee = 'authenticated'
           and privilege_type not in ('SELECT', 'INSERT', 'UPDATE', 'DELETE'))
       -- A new table's anon grants are removed by its own migration, not by the defaults.
       or (grantee in ('anon', 'public') and not is_probe)
    union all
    select format('%s: authenticated lacks %s', t.name, p.privilege)
    from private_tables t
    cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) as p(privilege)
    where not t.is_probe
      and t.relkind in ('r', 'p')
      and not has_table_privilege('authenticated', t.oid, p.privilege)
  )
  select string_agg(problem, E'\n' order by problem) into problems from found;

  if problems is not null then
    raise exception E'table privileges are not as expected:\n%', problems;
  end if;
end
$$;

rollback;

select 'table privileges verification passed' as result;
