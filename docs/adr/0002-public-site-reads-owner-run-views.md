# The public site reads live, owner-run views in a `published` schema

Until now the app was private, with no public-facing component. That was the line in
[PRODUCT.md](../PRODUCT.md), and `anon` held no grant on any table. The final build (#160)
opens a **public site** that anyone can read without signing in. We decided (#163,
2026-12-09) that the public site reads only from views in a schema of their own,
`published`. Each view names its columns explicitly and is filtered to the published
owner's rows, minus **Unpublished days**. `anon` gets `USAGE` on that schema and `SELECT`
on its views, and nothing else. The private tables stay in `public` with their ownership
model unchanged and `anon` still revoked. The server reads the views through the API with
the publishable key and renders the pages. No Supabase client runs in a visitor's
browser, and the public side has no write path of any kind.

**Amended 2026-12-27 (#165, #222):** reading is an exception to "minus Unpublished days".
An Unpublished day never affects it, so the reading views do not filter on them.
`scripts/verify-published-views.sql` exempts each one by name.

**Amended 2026-12-27 (#238):** `anon` can now also run one function that writes, for the
owner's phone. It is not part of the public site; see
[ADR 0003](0003-phone-writes-nutrition-with-a-token.md).

## Considered options

- **A scheduled copy into snapshot tables** (pg_cron, or a Railway job), which was the
  first proposal. Its main reason was a 3-hour publishing delay, which a copy can hold
  and a view cannot. The delay was then dropped: the hourly sync already lags, and runs
  carry no location. Without the delay, a copy adds a job that can stop silently and
  protects no better. Copying the wrong column leaks exactly as much as selecting it in
  a view.
- **Moving the private tables into their own schema as well.** Once `anon` can reach
  nothing outside `published`, a second move adds work without adding protection.
- **A dedicated Postgres login role over a direct connection.** It needs a new secret
  and connection handling, and gains nothing over `anon` restricted to one schema.

## Consequences

- **The views must run with their owner's rights, not the caller's.** That is how
  `anon` reads through them without any grant on the private tables. Supabase's security
  advisor flags this as a "security definer view". This is intended: do not switch the
  views to `security_invoker`, which would make them return nothing to `anon`.
- **Everything in a published view is public as soon as it is synced.**
  - Never use `select *`.
  - Adding a column to a view is a publishing decision, not a refactor.
  - Free-text fields deserve particular care.
- **The views have to know whose rows to show.** The local database holds test accounts
  as well, so the published owner's user id lives in a one-row setting, set once locally
  and once on hosted.
- **Rules that need private plumbing are computed inside the view.** The **Untracked
  food day** rule needs the last Garmin **Worker run** for days before the **Switch-over
  day**, so the view exposes only the per-day flag, never the worker timestamps.
- **Hosted needs one manual step.** The `published` schema is not exposed to the API by
  default. Exposing it on hosted Supabase is a manual step for the owner, as it was for
  `weather`.
- **The privilege check now has a positive case.** It must show that `anon` can read
  the `published` views and nothing else, locally and on hosted. The #97 revokes of
  `TRUNCATE`, `TRIGGER` and `REFERENCES` from `authenticated` go into the same
  migration work.
- **Anyone holding the publishable key can query the views directly**, bypassing the
  page cache. That exposes nothing beyond what the pages already show.
