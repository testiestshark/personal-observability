# Deliberate non-goals

Decisions _not_ to do something, recorded with the date and the reason so they are not
raised again as oversights. Outstanding work lives in GitHub issues.

- **Removing the signup code now that signup is closed.** Decided on 2026-08-19.
  Public signup is off in two places — `VITE_ALLOW_SIGNUP` defaults to closed (see
  [`signup-policy.ts`](../src/lib/auth/signup-policy.ts)) and _Allow new users to sign
  up_ is off in the Supabase dashboard, which is the authoritative block. The `signUp`
  server function, the login page's create-account mode and the flag itself are
  deliberately **kept**: the owner may want a second account later, and re-opening
  should be a flag flip plus a dashboard toggle, not a rewrite. They are gated, not
  dead code — do not strip them as unreachable.
  Local Supabase keeps signup enabled; set `VITE_ALLOW_SIGNUP=true` in `.env.local`
  to create test accounts.

- **Weigh-in CSV import, in any form.** Dropped on 2026-08-19. The import existed to
  load historic entries once; that is done, this is a single-user app, and weigh-ins now
  come from the PWA daily. `src/lib/weight/csv.ts`, its test and
  `scripts/import-weights.ts` were deleted rather than left as ~856 lines with no
  callers. Recoverable from git history if a bulk import is ever needed again.
- **Splitting the non-component exports out of `src/components/ui/`.** Decided on
  2026-08-19. That directory is vendored shadcn code; its CLI would undo the split on
  the next regeneration. `react-refresh/only-export-components` is switched off for
  that path in `eslint.config.js` instead, and remains on everywhere else.

- **Correlating Garmin and Hevy records of the same gym visit.** Decided on 2026-09-29
  (#21). The owner does not record strength training on the watch, so a Garmin
  strength activity never exists alongside a Hevy workout. The "future presentation
  layer may correlate them" notes in [ARCHITECTURE.md](ARCHITECTURE.md) and
  [HEVY.md](integrations/HEVY.md) describe work that will not be built; ingestion
  keeps each source's records separate regardless.

- **Storing or showing Hevy's workout-level note.** Decided on 2026-10-10 (#29). Hevy
  lets you write a free-text note on a whole workout (`description` in the API). The
  owner does not use it, so the sync deliberately drops it and the workout detail view
  does not show it. Per-exercise notes are different: they are stored and shown.
  Reopen only if the owner starts writing workout notes.

- **A route map, or any stored route coordinates, for Garmin activities.** Decided on
  2026-10-10 (#72). The Garmin worker deliberately omits GPS data
  ([GARMIN.md](integrations/GARMIN.md)), and a hosted copy of run routes would hold the
  owner's home address. The activity detail page shows the stored summary metrics, and
  splits (#95) are time, distance, pace, heart rate and elevation per lap, with no
  positions. Do not add
  start or end coordinates to laps "for completeness". Reopen only if the owner decides
  a map is worth keeping location data for.

  **Amended 2026-10-25 (#131, [ADR 0001](adr/0001-run-weather-from-a-discarded-start-point.md)):**
  the worker may read an activity's start coordinate, round it to one decimal place and
  use it in memory to fetch run weather. That is the only permitted use. Storing or
  logging a coordinate, in any precision, is still a non-goal, as are route maps.

- **A tunnel for opening the local app away from home Wi-Fi.** Decided on 2026-10-06
  (#58). `bun run local` serves the phone over the same Wi-Fi only. A tunnel would put
  a build with a one-tap sign-in and a copy of real data on a public address.

- **A separate port per worktree.** Decided on 2026-10-06 (#58). `bun run local` always
  takes port 8080, replacing whichever worktree was being served, so the phone address
  never changes. The on-screen branch badge says which one is showing.

- **Invented seed data for local development.** Decided on 2026-10-06 (#58). Local data
  is a copy of the hosted data (`bun run local:pull`), which is the only source that
  looks like the live app and includes manual entries. There is no `supabase/seed.sql`.

- **Pagination or "load more" for the weigh-in History list.** Settled on 2026-08-19.
  `HISTORY_LIMIT` is 10,000 rows — about 27 years of daily weigh-ins. Closed, not a gap.
- **End-to-end / browser tests.** Considered and deferred on 2026-08-15. Playwright
  against a local Supabase stack would catch auth, routing and RLS regressions that unit
  and component tests cannot — but it needs Docker in CI, runs in minutes rather than
  seconds, and flaky runs on a solo project train you to ignore red builds. The CI
  workflow is deliberately structured so an E2E suite can be added as a _separate_
  workflow later without slowing this one down.
- **Application-level roles** (admin / editor / viewer). Ownership via
  `user_id = auth.uid()` is the only differentiation this product has, by policy. See
  [ARCHITECTURE.md § Roles and ownership policy](ARCHITECTURE.md#roles-and-ownership-policy).
- **Building on `src/integrations/supabase/`.** Those files are Lovable-generated and
  implement a superseded `localStorage`/Bearer approach. They cannot be deleted (Lovable
  regenerates them) and must not be extended. Use `src/lib/auth/`.

- **The GitHub App "Connect GitHub" flow.** Decided on 2026-10-10 (#20). GitHub is read
  with one fine-grained personal access token per account, held in Railway, instead of an
  installation flow. An App only reaches accounts and orgs where it is installed and
  needs refresh-token rotation; for one owner with two accounts that is more machinery
  than the job needs. [GITHUB.md](integrations/GITHUB.md) is superseded for reading data.
  Reopen only if the app ever becomes multi-user or a "Connect" button is wanted.
- **All branches, for GitHub activity.** Decided on 2026-10-10 (#20). Default branch
  only, which matches the numbers GitHub shows and keeps the worker cheap.
- **Repo names, commit headlines, or even a repo count for the second GitHub account.**
  Decided on 2026-10-10 (#20). That account is counts-only (`detail = 'counts_only'`):
  its queries never select names or messages, a contract test enforces it, and nothing
  but per-type daily counts is stored. Do not add specifics "for completeness".
- **PR, review and issue titles in the first GitHub version.** Decided on 2026-10-10
  (#20). Only the commit list (first account) is itemised; everything else is a count.
- **Bucketing GitHub activity by the commit's own offset when travelling.** Decided on
  2026-10-10 (#20). Superseded in practice by the next entry.
- **Re-bucketing GitHub counts into `Europe/London` days.** Decided on 2026-10-10 (#74,
  #20). GitHub does not honour sub-day `from`/`to` windows and buckets by UTC calendar
  date, so a London-day query spans two dates and double-counts. All GitHub counts use
  GitHub's own UTC date (the **GitHub day**) and the page says so. Account A's commit
  list may still show times in London.
- **A classic `repo` token, or a fine-grained token for account B.** Decided on
  2026-10-10 (#74). `repo` is write access to everything. A fine-grained token cannot
  carry `read:user`, so account B's private work would come back as one unsplit lump.
  Account A uses a fine-grained read-only token; B uses a classic token with `read:user`
  and nothing else, which can read no code and no repo, PR, issue or organisation name.
- **A narrower, ingest-only login for the sync workers (#79).** Decided on 2026-10-10
  (#102). Every worker signs in with the owner's app login, so a leak of any worker's
  environment exposes the owner's data, not just that worker's tables. A restricted
  credential (an ingest-only role writing through a security-definer function) was
  considered and not built: the workers add per-day counts and the owner's own health
  metrics, which the owner accepts the risk on, and the weak point is access to the
  Railway project itself, which the account baseline in #94 covers. Reopen if a worker
  ever holds anything more sensitive than counts, or if content-level data is added.

- **A time of day for weigh-ins.** Accepted on 2026-12-09 (#161). Every weigh-in is
  stamped at noon UTC, so the time it was taken is lost. Weight is a once-a-day value,
  and noon UTC keeps the **Local day** correct in both GMT and BST. Reopen only if
  more than one weigh-in a day becomes useful.
- **Preparing for Hevy Pro lapsing.** Accepted on 2026-12-09 (#161). The Hevy API is
  Pro-only, and what happens to an existing key when Pro ends is unverified
  ([HEVY.md](integrations/HEVY.md)). Nothing is built ahead of time: if it lapses,
  the sync fails, stored workouts stay, and the failure alert (#167) reports it.
- **A second weather source, or a guarantee for run weather.** Accepted on 2026-12-09
  (#161). Open-Meteo is free, keyless and unguaranteed, and its values are modelled,
  not measured. Run weather only decorates a run, so an outage costs little
  ([ADR 0001](adr/0001-run-weather-from-a-discarded-start-point.md)).
- **Telling an unlogged day from a broken Shortcut.** Accepted on 2026-12-09 (#161) for the
  MyFitnessPal link to Garmin, and again on 2026-12-27 (#25) for the phone. From the
  **Switch-over day**, any ended day the phone sent no Calories eaten for is an **Untracked
  food day** (see [CONTEXT.md](../CONTEXT.md)). A broken Shortcut looks the same as not
  logging, so the public site can say food went untracked on a day it was logged. A run
  sends the last 3 days, so a short break fills itself in.
- **Journal entries, daily reflections and mood, energy, focus, stress and meaning
  tracking.** Decided on 2026-12-09 (#163). The final build opens a public site, and
  these are the most private things the app was going to hold. Building them only to
  keep them off the public site is not worth it for the finished project. Reopen only
  as a private-only domain with its own decision.
- **Computer activity and manually recorded iPhone Screen Time.** Decided on 2026-12-09
  (#163). Dropped from the final build. Neither has a source that runs without the
  owner's daily effort, and neither is wanted on the public site.
- **A deliberate delay before data is published.** Decided on 2026-12-09 (#163). A
  3-hour delay was proposed and dropped. The hourly sync workers already lag behind
  real time, runs carry no location, and a delay is what would have forced a scheduled
  copy instead of live views ([ADR 0002](adr/0002-public-site-reads-owner-run-views.md)).
  The public site shows full run start times. Reopen only if the owner wants
  "where I am now" to be less inferable.
- **Unpublishing a single run, or a single domain on a day.** Decided on 2026-12-09
  (#163). The only switch is a whole **Unpublished day**, which the owner does not
  expect to use often. Finer switches add a table and a filter per domain for little
  use.

- **Removing or recovering an authenticator in the app.** Decided on 2026-12-26 (#212).
  A screen that removes the second factor, or gets round it, is one more way past it, and
  one owner rarely needs either. Getting back in after losing the password or the
  authenticator is a set of steps in
  [AUTHENTICATION.md](AUTHENTICATION.md#getting-back-in) (#213).
- **Automating a Goodreads login.** Decided on 2026-12-09 (#165). It would put full Amazon
  account access in a worker, the terms exclude robots, and Amazon challenges automated
  logins. The worker reads the public shelf widget instead
  ([GOODREADS.md](integrations/GOODREADS.md)). If the widget is retired, the fallback is
  entering books by hand.
- **Keeping the owner's Goodreads ratings or reviews.** Decided on 2026-12-27 (#165). The
  owner does not want them stored or shown. Ratings were briefly stored locally in #223 and
  then deleted. The worker asks Goodreads not to send either, and the CSV import (#224) must
  skip both.
- **Book start dates, or a "Finished" label on the date.** Decided on 2026-12-27 (#165). The one
  date under a book on `/reading` is its Finish date, and the owner is happy with it unlabelled.
  Goodreads gives no start date in the shelf widget or the export, so the worker could only
  record the day it first saw a book being read.
