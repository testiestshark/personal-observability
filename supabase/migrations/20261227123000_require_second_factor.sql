-- The second factor, enforced by the database (#213). The app already treats a session
-- that has not passed the code step as signed out, but Supabase issues that session as
-- soon as the password is right, and it works against the API directly. These rules make
-- the database refuse it as well, for weight entries and unpublished days.
--
-- Only those two tables. The sync workers sign in with a password and nobody there to
-- enter a code, so the tables they write to cannot have this rule.

-- For functions the policies call. It is not an exposed schema, so nothing in it can be
-- called through the API.
create schema private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

-- True when this session is as strong as its account asks for: the code was entered, or
-- there is no confirmed authenticator. Security definer because `authenticated` cannot
-- read auth.mfa_factors. It takes no argument, so it only ever answers for the caller.
create function private.second_factor_satisfied()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal' = 'aal2', false)
    or not exists (
      select 1 from auth.mfa_factors
      where user_id = (select auth.uid()) and status = 'verified'
    );
$$;

revoke all on function private.second_factor_satisfied() from public, anon, authenticated;
grant execute on function private.second_factor_satisfied() to authenticated;

-- Restrictive, so each is an extra condition on top of the four ownership policies. A
-- permissive one would be an alternative to them and open every row. The call is in a
-- subquery so that Postgres runs it once per statement, not once per row.
create policy "Second factor required when the account has one"
  on public.weight_entries as restrictive for all
  to authenticated
  using ((select private.second_factor_satisfied()))
  with check ((select private.second_factor_satisfied()));

create policy "Second factor required when the account has one"
  on public.unpublished_days as restrictive for all
  to authenticated
  using ((select private.second_factor_satisfied()))
  with check ((select private.second_factor_satisfied()));
