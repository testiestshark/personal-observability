# Architecture

## Stack

TanStack Start (React 19 + Vite, SSR via Nitro) on the frontend, Supabase (Postgres, Auth, Storage) as the backend. Package manager/runtime: Bun.

## Integration architecture

**Status: Garmin health and activities implemented; Hevy and GitHub planned**

Personal Observability will aggregate records from provider-specific integration
boundaries into its own database:

```text
                     Personal Observability
                            Database
                               ^
                   +-----------+-----------+-------------+
                   |           |           |             |
             Garmin bridge   Hevy API    GitHub   Goodreads widget
                   ^           ^           ^             ^
                 Garmin      Hevy app    GitHub      Goodreads
```

The intended responsibilities are:

- **Garmin bridge:** daily health, recovery metrics, and recorded Garmin fitness
  activities, runnable locally or as an outbound-only Railway cron worker.
- **Hevy:** detailed strength workouts, exercises, sets, repetitions, and weight,
  read directly from Hevy's public API.
- **GitHub:** development and productivity activity.
- **Goodreads:** the books the owner is reading, has finished and wants to read, from the public shelf widget.
- **Personal Observability database:** canonical aggregation layer and long-term
  source of truth.

External services are data providers; Personal Observability owns its canonical
history. Records from different domains can be combined by time and date, but
must retain provenance concepts such as their original source, ingestion
provider, external identifier, and ingestion time.

Provider boundaries should translate external payloads into internal records so
one provider can be replaced without changing unrelated product code. In
particular, the unofficial Garmin adapter may later be replaced by Garmin's
official API or a different health provider.

Garmin owns its recorded fitness activities, such as runs; Hevy owns workouts
(strength training), which are never recorded on the watch. Source-specific
external IDs keep each record traceable to its provider. Correlating the two is a
[non-goal](NON_GOALS.md). Terms follow [CONTEXT.md](../CONTEXT.md).

Detailed planned designs:

- [Direct Hevy activity integration](integrations/HEVY.md)
- [Goodreads reading integration](integrations/GOODREADS.md)
- [Nutrition from the phone](integrations/NUTRITION.md)
- [Garmin health and wellness integration](integrations/GARMIN.md)
- [Railway-hosted Garmin sync](integrations/RAILWAY.md)
- [The checker](integrations/CHECKER.md), which messages the owner when a source breaks, a Garmin field goes missing or a GitHub token nears expiry
- [The weekly backup](BACKUP.md), which the checker makes
- [GitHub activity, two accounts](integrations/GITHUB_MULTI_ACCOUNT.md) (supersedes [GitHub integration](integrations/GITHUB.md))

### The `weather` schema

Run weather (#131) is the first table outside `public`: `weather.run_weather`, one row per
Garmin run, written by the Garmin worker after it stores activities and read through the
API. Anything the API serves must be listed as an exposed schema, so `supabase/config.toml`
has an `[api]` block naming `weather` (and `published`, below) for the local stack, and hosted needs the same added
by hand in the dashboard (a migration cannot do it).

A local database that lacks the schema (before this migration is applied) makes PostgREST
fail to start. If `supabase start` reports `schema "weather" does not exist` (or `"published"`), comment out
the `[api]` block, start, run `bunx supabase migration up --local`, restore the block, then
`supabase stop` and `start`. The table follows the standard ownership pattern; see
[GARMIN.md](integrations/GARMIN.md#run-weather) for the worker behaviour.

### The public site's read path

Decided in [ADR 0002](adr/0002-public-site-reads-owner-run-views.md). The public site reads
only from views in the `published` schema:

- `published.daily_steps` (#177): steps.
- `published.daily_health` (#179): weight, sleep duration, resting heart rate and VO2 max,
  one row per Local day that has any of them. Weight goes on the Local day of its weigh-in
  time, and the earliest weigh-in of a day wins. When the owner slept and woke is private.
- `published.daily_calories` (#180, #240): Calories eaten, Macros, Calories expended and the
  Calorie goal, and whether the day is an **Untracked food day** (`CONTEXT.md`). From the
  **Switch-over day**, food is the phone's and every ended day has a row. Before it, food is
  Garmin's, only days Garmin has a row for are there, and the view works the flag out from the
  last successful Garmin **Worker run** and when the day was fetched; both times stay private.
  So a date missing since the switch-over shows that the owner hid it, though never what it held.
- `published.daily_github` (#183, #245): how many contributions, one row per **GitHub day**
  (UTC) and detail level. The split by type, repository names, account labels, logins and
  commit headlines are private.
- `published.runs` and `published.run_laps` (#181): each run's stats, run weather, start
  time and laps. The activity's name is private, because Garmin puts the town in it, and so
  is its Garmin Connect id. The public pages title a run by its type instead. Run weather is
  rounded to what the pages show.
- `published.workouts`, `published.workout_exercises` and `published.workout_sets` (#182):
  Hevy workouts with their exercises, sets and per-exercise notes. An exercise or a set is
  published exactly when its workout is. Hevy's workout and exercise template ids are
  private; `superset_id`, a small number that only groups exercises, is not.
- `published.currently_reading` (#222): title, author, cover address and position of each
  book being read. Goodreads' ids are private, except that a cover's address holds the
  book's. Unpublished days do not apply to it.
- `published.finished_books` (#223): Finish date, title, author, cover address and
  Goodreads' book id of each Read-through. The review id, which leads to the owner's profile,
  is private. Unpublished days do not apply to it.
- `published.want_to_read` (#226): title, author, cover address, Goodreads' book id and
  position of each book the owner wants to read. Unpublished days do not apply to it.

How it works:

- **The views** list their columns, join to the published owner and run with their owner's
  rights. `anon` holds `USAGE` on the schema and `SELECT` on each view, and nothing else.
  A new view needs its own `grant select ... to anon`, and its columns added to the list
  in `scripts/verify-published-views.sql`.
- **The published owner** is one row in `publishing.published_owner`. The `publishing`
  schema is not exposed to the API, and no API role can use it. With no row, every view is
  empty. `bun run local` sets it to the dev account.
- **Unpublished days** are rows in `public.unpublished_days`, an ordinary owned table. The
  switch on the day view under `/me` adds and removes them. Every published view but the
  reading ones leaves them out through one shared view, `publishing.owner_unpublished_days`, with its own
  record's day in place of `metrics.day`:

  ```sql
  and not exists (
    select 1 from publishing.owner_unpublished_days as hidden
    where hidden.day = metrics.day
  )
  ```

  `scripts/verify-published-views.sql` fails for a published view that does not use it.
  Reading views are exempt, each by name, because an Unpublished day never affects reading
  (decided in #165). Do not exempt anything else without the owner's decision.
  Add a check there that a hidden day's rows really go, as it does for steps.

- **The server** reads the views with `src/lib/public-site/published-client.server.ts`,
  which is always `anon` and reads no cookies.
- **Public pages** send `Cache-Control: public, max-age=300`, or `no-store` when their data
  failed to load. A day the owner hides can stay on a cached page for that long. A cached
  page is served to everyone, so it must not depend on who asked: the root route does not
  look the user up on them (`readsSession` in `src/lib/auth/route-guard.ts`),
  because router context is written into the HTML.

**Owner steps on hosted**, once, in this order:

1. Review and apply the migration: `bunx supabase db push --dry-run`, then
   `bunx supabase db push`.
2. Run `scripts/verify-published-views.sql` and `scripts/verify-table-privileges.sql`
   against hosted, as described under
   [Roles and ownership policy](#roles-and-ownership-policy). Stop here if either fails:
   nothing is public until the next two steps.
3. Dashboard > Settings > API > Exposed schemas: add `published`. Do not add `publishing`.
4. Dashboard > SQL Editor: name the published owner, using the email of the hosted account.
   It must report one row.

   ```sql
   insert into publishing.published_owner (user_id)
   select id from auth.users where email = '<owner email>'
   on conflict (singleton) do update set user_id = excluded.user_id
   returning user_id;
   ```

5. Check through the API, with the hosted URL and publishable key from `.env.production`.
   The first call returns steps (the other views work the same way); the second returns `42501 permission denied for table`.

   ```powershell
   curl.exe -H "apikey: <publishable key>" -H "Accept-Profile: published" "<url>/rest/v1/daily_steps?limit=1"
   curl.exe -H "apikey: <publishable key>" "<url>/rest/v1/daily_health_metrics?limit=1"
   ```

For the unpublished days migration (#178), repeat steps 1 and 2, and also run
`scripts/verify-unpublished-days-rls.sql`. Until it is applied, the day view says it can't
tell whether a day is published, and no day is hidden.

For the daily health migration (#179), repeat steps 1 and 2. If step 4 is already done,
its readings are public as soon as the migration is applied, so check the result of step 2
straight away. Until it is applied, `/` says that health readings can't be shown.

For the daily calories migration (#180), repeat steps 1 and 2. If step 4 is already done,
its values are public as soon as the migration is applied, so check the result of step 2
straight away. Until it is applied, `/` says that calories can't be shown.

For the GitHub migrations (#183, #245), repeat steps 1 and 2. As with #179, the data is
public at once if step 4 is done. The page reads the `contributions` column that #245
adds, so until that migration is applied, `/` says that GitHub can't be shown.

For the published runs migration (#181), repeat steps 1 and 2. Until it is applied, `/runs`
says that runs can't be shown.

For the workouts migration (#182), repeat steps 1 and 2. If step 4 is already done, every
workout is public as soon as the migration is applied, so check the result of step 2
straight away. Until it is applied, `/workouts` says that workouts can't be shown.

For the reading migration (#222), repeat steps 1 and 2, and also run
`scripts/verify-reading-rls.sql`. Until it is applied, `/` says that the books being read
can't be shown, and is sent with `no-store`.

For the finished books migrations (#223, the one after it that drops ratings, and #225), do the
same. They replace the function the worker calls, so the worker must be built from the same
commit or later. Until the first two are applied, `/` and `/reading` say that finished books
can't be shown. Until the #225 one is, the CSV import fails.

For the want-to-read migration (#226), do the same. It replaces that function again, and the
new one refuses an older worker's two shelves. Until it is applied, `/reading` says that this
section can't be shown.

For the migration that removes a book only after two syncs miss it (#236), do the
same. The function takes the same arguments as before, so the worker does not change.

Until step 3, `/` says that each section can't be shown; between steps 3 and 4 it says
nothing is published yet.

## Environments and sync model

Two independent Supabase projects exist:

- **Hosted** — used by the Lovable-deployed app. Lovable commits changes straight to this repo's `main` branch; pushes to `main` sync back into the Lovable editor. The hosted Supabase project is the one referenced by the (removed-from-git) original `.env` values and `supabase/config.toml`'s linked `project_id`.
- **Local** — used only for local development, run via `bunx supabase start` (Docker). Local Postgres/Auth/API are ephemeral per machine. `bun run local` starts the stack, creates the dev account and fills an empty database with a copy of the hosted data — see [LOCAL_DEV.md](LOCAL_DEV.md).

Local frontend always talks to local Supabase; the running app never talks to the hosted project. The one crossing is `bun run local:pull`, a script that reads hosted data through the Supabase CLI and loads it into the local database. The relationship is:

```
Local frontend → local Supabase API (127.0.0.1:54321) → local Postgres (127.0.0.1:54322)
```

The hosted Lovable app has the equivalent relationship against the hosted project, independently.

**The hosted build gets its public config from the committed `.env.production`**, because Vite inlines `VITE_*` at build time and a gitignored `.env` on a developer machine can never reach Lovable's builder. The request-scoped server client prefers the unprefixed `SUPABASE_*` runtime variables and falls back to those same build-time `VITE_SUPABASE_*` public values. This is safe only for the public project URL and publishable key; any actual secret must remain a server-side runtime variable configured in the hosting panel.

When rotating these, take the values from the _hosted_ project's dashboard (Project Settings → API on `ivdhucdiycnbgvdetagw`) — never from `.env.local`, which points at the local stack, and never from `.env`, which historically held a **different, now-defunct project** (`sepdqkfqgysnuriynhid`) and is a live trap for exactly this mistake. Verify after any change by building and grepping the bundle:

```powershell
bun run build
Select-String -Path .output/public/assets/*.js -Pattern "ivdhucdiycnbgvdetagw" -List
```

## Secrets policy

Two categories, treated differently:

- **Public config** — the Supabase project URL and publishable/anon key (`sb_publishable_*`). These are inlined into the client bundle and served to every visitor by design; RLS is what protects the data, not their secrecy. They may be committed.
- **Secrets** — the service-role key (`sb_secret_*`), database passwords, any provider client secret. Never committed under any circumstance. The one committed password is the local dev account's (`12345678`, see [LOCAL_DEV.md](LOCAL_DEV.md)): it is not a secret, because it only opens the database on the developer's own machine.

Files:

- `.env.example` — committed, placeholder values only, documents every variable the app reads. Never put a real credential in this file.
- `.env.production` — **committed on purpose**, holds the hosted project's public config only. Vite inlines `VITE_*` at _build_ time, so a gitignored file on a developer machine can never supply them to Lovable's build; this file is how the hosted bundle gets the right project. Loaded only for production builds, so local `bun run dev` is unaffected and still uses local Supabase. Secrets must never go here.
- `.env.local` — gitignored (matched by the `*.local` rule in `.gitignore`), holds real local-Supabase values. Never commit this file.
- `.env` — gitignored. Historically this repo committed a `.env` with real hosted credentials; it has since been untracked (`git rm --cached`) and `.env` added to `.gitignore`. Don't recreate a committed `.env`.
- `SUPABASE_SERVICE_ROLE_KEY` (read by `src/integrations/supabase/client.server.ts`) bypasses Row Level Security. It must only ever be read via `process.env`, never `import.meta.env`/a `VITE_`-prefixed name — Vite only inlines `VITE_*` variables into the client bundle, so this convention is what keeps the service-role key out of frontend code. Never import `client.server.ts` from a route file or anything shipped to the browser.
- Restart `bun run dev` after changing any environment variable — Vite only reads `.env*` files at startup.

## Authentication

Supabase Auth with email + password. The session lives in **cookies**, not `localStorage`, and all auth operations run through TanStack Start server functions.

- `src/lib/auth/supabase-request.server.ts` — builds a request-scoped Supabase client whose cookie access is wired to TanStack Start's `getCookies`/`setCookie`. Must be constructed per request, never cached in a module-level variable, or one visitor's session would leak into another's render.
- `src/lib/auth/require-user.server.ts` — `requireUser()`, the one check that a request is fully signed in (whose rows it sees is RLS's job). Every server function that touches private data calls it first, importing it dynamically inside the handler; do not write another copy.
- `src/lib/auth/auth.functions.ts` — `getCurrentUser`, `signIn`, `submitSignInCode`, `signUp`, `signOut` and the authenticator setup as server functions. Follows the repo convention that `*.functions.ts` ships RPC stubs to the client, so it imports the `.server.ts` module dynamically inside each handler.
- `src/lib/auth/sign-in-state.ts` — `readSignInState()`, which tells signed out, password only and fully signed in apart. `requireUser()` and `getCurrentUser` both rest on it.
- `src/lib/auth/authenticator.ts` — sets up an authenticator and checks its codes.
- `src/routes/__root.tsx` — `beforeLoad` resolves the user and puts it in router context (except on the public site, whose pages are cached for everyone), then applies `src/lib/auth/route-guard.ts`: signed out, every page redirects to `/login` unless it is in the `isPublicPath` allowlist (`/`, `/reading`, `/runs`, `/workouts`, one run's or workout's page, and `/login`); signed in, `/login` redirects to `/me`. The private app lives under `src/routes/me/`. The guard only protects pages: every server function behind them checks the user itself, with `requireUser()`.
- `src/routes/login.tsx` — sign in / sign up form and the code step, rendered without the app shell.

**Why cookies rather than `localStorage`:** the server can read cookies. This is what lets SSR loaders know who the user is on first paint, and it is a hard requirement for provider callbacks (see [integrations/GITHUB.md](integrations/GITHUB.md)) — a top-level browser navigation back from GitHub carries cookies but no `Authorization` header.

**No auth token reaches client-side JavaScript.** Every auth call goes through a server function, and the session cookies are httpOnly. A Supabase client does exist in the browser bundle (Lovable's generated one, see below), but nothing ever signs in through it, so it holds no session.

**Session cookies.** `src/lib/auth/session-cookies.ts` sets every option itself rather than relying on `@supabase/ssr` defaults:

| Option     | Value                                                                                                    |
| ---------- | -------------------------------------------------------------------------------------------------------- |
| `httpOnly` | Always                                                                                                   |
| `secure`   | Always, except when the app talks to a Supabase on this machine: a phone opens `bun run local` over HTTP |
| `sameSite` | `lax`, so a provider callback's top-level navigation still carries the session                           |
| `path`     | `/`                                                                                                      |
| `maxAge`   | 30 days                                                                                                  |

**A device stays signed in for 30 days from its last use.** The cookies are rewritten, and the 30 days start over, when the hourly access token is renewed, so the count can start up to an hour before the very last use. They are deliberately not rewritten on every request: a slow response could then put back a refresh token that a parallel request had just replaced. The limit is the cookie's; Supabase itself puts no expiry on the refresh token.

**Signing out** (`src/lib/auth/end-session.ts`). _Sign out_ ends this device's session only. _Sign out everywhere_ ends every session, but an access token already issued stays valid at the Supabase API until it expires, up to an hour. The Railway workers sign in afresh on every run, so neither button stops them. A local Garmin worker keeps a saved session, so after signing out everywhere run `bun run garmin:setup:live` again.

**Authenticator codes.** An account with a confirmed authenticator needs its code after the password at every new sign-in; an account without one, such as the local dev account, does not. Supabase issues a session as soon as the password is right and records in its token whether a code followed (`aal1` or `aal2`), so the app treats an `aal1` session on such an account as signed out. The list of authenticators is read from the auth server on every request, never from the cookie. The database enforces it separately for weight entries and unpublished days; see [Second factor in the database](#second-factor-in-the-database).

Whenever a code is accepted, at setup or at sign-in, Supabase ends the account's password-only sessions. A Railway worker signs in again on its next run, but a local Garmin worker's saved session needs `bun run garmin:setup:live` again. The app has no way to remove an authenticator, on purpose; [AUTHENTICATION.md](AUTHENTICATION.md#getting-back-in) has the steps for a lost password or authenticator.

**Generated scaffolding.** `src/integrations/supabase/client.ts`, `auth-middleware.ts` and `auth-attacher.ts` are Lovable-generated (`// This file is automatically generated`) and implement a different, `localStorage` + `Authorization: Bearer` approach. Don't build on them; use `src/lib/auth/` instead. Don't edit or delete them either — Lovable regenerates them (see below).

**Don't build on Lovable's generated auth scaffolding.** `attachSupabaseAuth` is not
currently registered as `functionMiddleware` in `src/start.ts`. The app's cookie-based
auth does not need bearer-token attachment: same-origin cookies accompany server-function
requests automatically.

**Signup lockdown.** This is a single-user product, so public signup should be disabled on the hosted project once the owner account exists — do it in the Supabase dashboard (Authentication → Sign In / Providers), _not_ via `supabase config push`. That command pushes the entire local `config.toml`, which sets only a few local options, so every unspecified auth setting would reset to CLI defaults — including `site_url`, which defaults to `http://127.0.0.1:3000` and would break hosted redirect/confirmation links. There is no `config pull` to recover current values first and no `--dry-run`. Local Supabase intentionally keeps signup enabled so test accounts can still be created.

For a step-by-step local verification procedure (signup, session persistence across
refresh, route protection, sign-out), see [AUTHENTICATION.md](AUTHENTICATION.md).

## Roles and ownership policy

Decided 2026-08-04. For the concrete table pattern and the two-gates mechanics (`GRANT`/`REVOKE` vs. RLS policies) these rules assume, see [supabase/README.md](../supabase/README.md). This section is the policy; that one is the how.

**No application-level roles.** Everyone who authenticates is just "the user" — there is no admin/editor/viewer distinction, no `role`/`is_admin` column anywhere. The only differentiation in the entire schema is row ownership: `user_id = auth.uid()`. This is deliberate, not an oversight — see `supabase/README.md` for why it's a complete model for a single-user app, and the specific triggers (a second user with different powers, sharing, background writes, file storage) that would make it insufficient. None of those apply yet, except one narrow background write that needs no role (the phone's nutrition, below). Don't add a permissions column "just in case" — an unenforced flag is worse than no flag, since it looks like a security boundary without being one.

If a genuine second tier is ever needed, it is **data** (a column checked inside RLS policies), not a custom Postgres role. Supabase's API layer only ever connects as one of `anon` / `authenticated` / `service_role` — there is no per-user Postgres role in this architecture, and building one means wiring a custom-claims hook, exposing the new role to PostgREST, and redoing every table's `GRANT`/`REVOKE` a second time. A column is scoped entirely to this schema and needs none of that.

**`service_role` is never used in application code.** Nothing under `src/` — no route, no server function, no middleware — may import `supabaseAdmin` from `src/integrations/supabase/client.server.ts`. It stays wired up and dormant. The only legitimate use is a one-off script run by hand from a terminal for genuine admin work (backfills, manual fixes) — something a developer watches happen, not deployed code that runs unattended. `bun run local` (`scripts/local/`) is the standing example: it uses the _local_ stack's key to create the dev account, and refuses unless the API it is talking to is on this machine. Reason: `service_role` bypasses Row Level Security entirely (`BYPASSRLS`), so any query it runs skips ownership checking completely; using it inside a normal request path would silently delete the entire ownership model for that query, with nothing in the database to catch the mistake. Revisit only when a feature genuinely has no user session to scope by (e.g. a scheduled sync job with nobody signed in) — not before. Note that even the future GitHub-callback design runs inside the user's own browser session via cookies, so it does not need this either.

**One write has no signed-in user.** The owner's phone posts nutrition totals with a secret token, and `public.receive_nutrition` checks it inside the database ([ADR 0003](adr/0003-phone-writes-nutrition-with-a-token.md)). It is the only function `anon` may run, and it uses no service-role key. The token's hash is in `ingestion`, a schema that no API role can use and that must never be exposed. Do not add another function for `anon` without a decision of its own.

**Mandatory verification after every migration that touches table privileges or RLS.** This is required, not best-effort — it already caught a real bug once (`weight_entries` shipped with `anon` holding table-level `SELECT`/`INSERT` on hosted that no migration asked for; typechecking and the build were both clean, only direct testing found it). After any `db push` that creates or changes a table:

1. Confirm `anon` has no grant on the table — either run `scripts/verify-table-privileges.sql` (below), or `curl` the table with the anon/publishable key and confirm `42501 permission denied for table`, not `200 []`. A `200` with an empty array means the table is reachable and only RLS is filtering — that's one gate, not two.
2. Confirm `authenticated` holds exactly `SELECT`, `INSERT`, `UPDATE` and `DELETE` on the table. `TRUNCATE`, `TRIGGER`, `REFERENCES` and `MAINTAIN` come from Supabase's defaults and must not be there; `TRUNCATE` in particular ignores RLS (#97). `scripts/verify-table-privileges.sql` checks this and the `anon` grants for every table in `public` and `weather`; add any new schema of private tables to it. The exceptions are `publishing`, `ingestion` and `backup`, where `authenticated` holds nothing; `scripts/verify-published-views.sql` checks those. Use it rather than `information_schema.role_table_grants`, which does not list `MAINTAIN`.
3. If the change touches `published` or `publishing`, run `scripts/verify-published-views.sql`. It shows that `anon` can read the published views and nothing else, and that a second user's rows never appear in them.
4. Confirm ownership isolation with a real second account — sign up a second test user, and confirm it cannot `select`, `insert` (as the first user), `update`, or `delete` the first user's rows. Anonymous (no session) must also see nothing.

Do this locally before pushing, and again against hosted after pushing — the two environments' default privileges are not guaranteed to match (this is exactly how the `weight_entries` gap happened: `db push` runs as `postgres`, and Supabase's default privileges auto-grant more to `anon` on hosted than local ever showed).

The `scripts/verify-*.sql` files roll everything back. None of them needs existing accounts: the `-rls` ones, `verify-nutrition.sql`, `verify-backup.sql` and `verify-published-views.sql` create two throwaway users inside that transaction, so real accounts and their data do not affect the result, and `verify-table-privileges.sql` uses no users. The `-rls` scripts do not replace the real second account in step 3. Locally, pipe one to the database container:

```powershell
Get-Content scripts/verify-table-privileges.sql | docker exec -i supabase_db_personal_observability psql -U postgres
```

On hosted, the CLI does not accept the `\set` line at the top, so leave it out. Run this from the checkout that is linked to the hosted project:

```powershell
Get-Content scripts/verify-table-privileges.sql | Select-Object -Skip 1 | Set-Content -Encoding ascii "$env:TEMP\verify.sql"
bunx supabase db query --linked -f "$env:TEMP\verify.sql"
```

### Second factor in the database

`public.weight_entries` and `public.unpublished_days` have a fifth policy on top of the four ownership ones (#213). It is `restrictive`, so it can only narrow them: when the account has a confirmed authenticator, the session must have passed the code step (`aal2` in its token), or it can read and change nothing. Without it, someone with only the password could skip the app and call the Supabase API directly. An account with no authenticator passes, so the local dev sign-in is unaffected.

The test is `private.second_factor_satisfied()`. `private` is a schema for functions that policies call: it must never be added to the exposed schemas, and `anon` has no access to it.

**One function reads past it.** `public.create_backup()` returns the signed-in user's rows from both tables without the code, but only encrypted, for the weekly backup ([ADR 0004](adr/0004-backup-is-encrypted-by-the-database.md), [BACKUP.md](BACKUP.md)). Any change to it is a security change: run `scripts/verify-backup.sql`.

**Only those two tables have it.** The sync workers sign in with the password alone, so the rule would stop them on any table they read or write. The published views run as their owner and are not affected. A new private table that no worker touches can have the same policy; copy it from `20261227123000_require_second_factor.sql` and add the table to `scripts/verify-second-factor-rls.sql`, which fails if the rule is on any other set of tables. Run that script after any change to these policies.

## Database migration policy

All permanent database changes must exist as version-controlled SQL migrations under `supabase/migrations/` — never hand-edited directly against either database. Workflow for a database change:

```powershell
bunx supabase migration new describe_change   # write SQL under supabase/migrations/
bunx supabase db reset                        # recreate + test the local database
bunx supabase db push --dry-run               # inspect what would deploy
bunx supabase db push                         # apply to hosted, only after review
```

Local Studio may be used to inspect and experiment, but the repository migration files are the permanent database history. This keeps local and hosted schemas reproducible from the same source of truth. When Lovable creates a reviewed database migration, pull the resulting GitHub commit before continuing local database work.

### Running alongside another Supabase project on the same machine

This machine also runs a second, unrelated Supabase stack. Both can run at once; three things keep them separate.

**1. Container names.** `project_id` in `supabase/config.toml` is the Docker container prefix for the _local_ stack — `supabase_db_personal_observability`, and so on. It is deliberately a readable name rather than the hosted project ref. It does **not** control which hosted project is linked: that lives in `supabase/.temp/project-ref` (gitignored) and still points at `ivdhucdiycnbgvdetagw`.

Changing `project_id` orphans the existing Docker volume, so the local database comes back empty — run `bunx supabase db reset` afterwards. Always `bunx supabase stop` _before_ changing it, since `stop` locates containers by the current value.

**2. Ports.** The two stacks are on different ports, so neither blocks the other:

|          | Personal (this repo) | Other stack |
| -------- | -------------------- | ----------- |
| API      | 54321                | 55321       |
| Postgres | 54322                | 55322       |
| Studio   | 54323                | 55323       |

**3. CLI account.** The Supabase CLI is signed into one account at a time globally, which is what causes the 403s described below. To pin _this repo_ to the right account regardless of global login state, add a personal access token to `.env.local` (gitignored):

```
SUPABASE_ACCESS_TOKEN=sbp_...
```

Bun loads `.env.local` for `bunx`, so every `bunx supabase …` run from this directory then uses that account automatically — no manual switching when moving between repos. Generate the token from the Supabase dashboard (Account → Access Tokens) while signed in as the personal account. It is a **secret**: `.env.local` only, never `.env.production` or `.env.example`.

### Troubleshooting: `403 ... does not have the necessary privileges`

Symptom — any command touching the _linked_ project (`db push`, `db push --dry-run`, `migration list`, `projects api-keys`) fails with:

```
unexpected login role status 403: {"message":"Your account does not have the necessary privileges..."}
```

**Cause: the Supabase CLI is signed in to the wrong account**, not a real permissions problem with this project. Multiple Supabase accounts are in play on this machine. Confirm with:

```powershell
bunx supabase projects list
```

If the output lists other projects and **not** `personal-observability` — the CLI is in the wrong account context and every call against `ivdhucdiycnbgvdetagw` will 403. Sometimes simply re-running the command flips the session back; when it doesn't, re-authenticate with `bunx supabase login`.

**Workaround that avoids the account problem entirely:** connect straight to Postgres, bypassing the management API, using the hosted connection string from Dashboard → Project Settings → Database:

```powershell
bunx supabase db push --db-url "postgresql://postgres:<PASSWORD>@db.ivdhucdiycnbgvdetagw.supabase.co:5432/postgres"
```

The password is a **secret** — pass it transiently, never commit it and never add it to `.env.production`. This has now cost debugging time on two separate occasions; check the account context _first_.

## Git workflow

- Before starting work: `git switch main` → `git pull --ff-only origin main` → `git status` (confirm a clean tree) before asking Lovable or Claude Code to make changes.
- Ordinary features: work on a `feature/short-description` branch, test locally with `bun run dev`, then commit/push and merge to `main` via GitHub. Lovable edits one active branch at a time — keep it on the branch you deliberately want it to edit.
- Avoid two simultaneous editors: don't have Lovable and Claude Code editing the same files at the same time. Rhythm: pull latest → choose one editor → finish the change → test locally → commit and push → wait for sync → pull again before switching tools.
