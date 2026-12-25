-- Remove the table privileges `authenticated` picked up from Supabase's defaults
-- (#97, #175). Migrations grant it SELECT, INSERT, UPDATE and DELETE; the defaults
-- added the rest. TRUNCATE is the one that matters: it ignores RLS, so a role that can
-- run SQL as `authenticated` could empty a table whatever its policies say. None of
-- them is reachable through the API, so nothing in the app or the workers uses them.
--
-- MAINTAIN (VACUUM, ANALYZE, LOCK TABLE and so on, new in Postgres 17) is not in #97
-- because information_schema.role_table_grants does not list it. It arrived the same way.

revoke truncate, trigger, references, maintain
  on all tables in schema public, weather
  from authenticated;

-- Tables created by later migrations. These run as `postgres`, so its defaults are the
-- ones that apply. Only `public` has any: Supabase sets none for `weather`.
alter default privileges for role postgres in schema public
  revoke truncate, trigger, references, maintain on tables from authenticated;
