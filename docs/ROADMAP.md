# Roadmap

The coarse view: milestones and data domains. **Concrete, pick-up-able tasks live in
GitHub issues** — that is where to look when deciding what to do next.

## Done

- Application shell: navigation (Today, Timeline, Insights, Integrations, Journal, Settings), mobile-first layout, mock placeholders.
- Local development environment: local Supabase stack, `.env.example`/`.env.local` split, repository-control docs (this set of files).
- Authentication: cookie-based Supabase Auth (email + password), `/login` route, route protection, 30-day sessions, an optional authenticator code at sign-in, sign out here or everywhere. Design in [ARCHITECTURE.md](ARCHITECTURE.md#authentication), local verification runbook in [AUTHENTICATION.md](AUTHENTICATION.md).
- Route layout for the public site (#176): the private app lives under `/me`, and `/` is public.
- First published data (#177): the public page shows daily steps, read from a `published`
  schema. See [ARCHITECTURE.md](ARCHITECTURE.md#the-public-sites-read-path).
- Unpublished days (#178): a switch on the day view hides a whole day from the public site.
- Published daily health (#179): weight, sleep, resting heart rate and VO2 max on the public page.
- Published calories (#180): calories eaten, expended and goal on the public page, with a
  line on days food went untracked.
- Published GitHub contributions (#183): one daily count for each account on the public page, with no split by type and no repository names (#245).
- Published runs (#181): a public run list and run pages, with laps and run weather.
- Published workouts (#182): `/workouts` lists every Hevy workout, each with a page of its exercises, sets and notes.
- Reading (#222 to #227, and #236), live since 2026-12-27: an hourly worker reads the Goodreads shelves. The public page shows the books being read and those finished on each day, and `/reading` shows the books being read, a shelf of finished books for each year, then the ones the owner wants to read. Past finish dates come from a Goodreads export. A book read twice has an entry for each reading. See [integrations/GOODREADS.md](integrations/GOODREADS.md).
- A way in for nutrition from the owner's phone (#238), live since 2026-12-27 (#242): a token-checked address that stores daily calories, protein, carbohydrates and fat. Today (#239) and the public page (#240) show them, in place of Garmin's calories from the first day the phone sent. See [integrations/NUTRITION.md](integrations/NUTRITION.md), and [integrations/NUTRITION_SHORTCUT.md](integrations/NUTRITION_SHORTCUT.md) for the Shortcut that sends them.
- Public page redesign: `/` is a day-by-day log under the owner's name. A strip of the last 30 days chooses one, and the page shows that day's training, steps, readings, calories and GitHub counts. Its theme is light or dark by the reader's preference.
- One look for the whole site: the private app uses the public site's theme, typeface and cards. Its day view has the same strip of days, date heading and card grid, and its sections sit beside the owner's name on a wide screen and along the bottom on a phone. A switch on the public home page and in the private app changes between light and dark, and the browser keeps the choice.
- Roles and ownership policy: user-owned-table RLS pattern documented and enforced ([supabase/README.md](../supabase/README.md), [ARCHITECTURE.md](ARCHITECTURE.md#roles-and-ownership-policy)).
- **Weight tracking — the first data domain wired end-to-end.** Schema and RLS via migration, kilogram scroll-wheel entry, month calendar, full weigh-in history, and a trend chart (raw readings under a 7-day moving average). Historic entries were backfilled once from CSV; that code has since been removed (see [NON_GOALS.md](NON_GOALS.md)).
- Testing and CI: Vitest + Testing Library, GitHub Actions running lint, format check, typecheck, test and build. See [TESTING.md](TESTING.md).
- Garmin health and activities, local and live: normalized schemas, RLS-backed
  dashboard reads, Dockerised worker, steps/calorie/sleep/resting-HR/VO2-max and
  recorded-activity ingestion, account authentication,
  hourly Windows scheduling, and successful end-to-end hosted sync.
- Garmin Railway production: hourly cron worker, persistent Garmin-session volume,
  fresh per-run app authentication, secure token upload helper, and operating runbook.
- Hevy strength workouts, operational on Railway since 2026-10-06: workouts with their
  exercises and sets, deletions, full-history backfill, an hourly cron worker, and a
  "Last synced" time on the Sources page. Design in
  [integrations/HEVY.md](integrations/HEVY.md), runbook in
  [integrations/RAILWAY_HEVY.md](integrations/RAILWAY_HEVY.md).
- GitHub contributions across two accounts, operational on Railway since 2026-10-11:
  an hourly cron worker for per-day contribution counts (and one account's commit
  headlines), backfilled from 2026-01-01. Shown in the app as the "Making" card on
  Today, with per-account status and a token-expiry warning on Sources (#78). Design and
  probe findings in
  [integrations/GITHUB_MULTI_ACCOUNT.md](integrations/GITHUB_MULTI_ACCOUNT.md), runbook
  in [integrations/RAILWAY_GITHUB.md](integrations/RAILWAY_GITHUB.md);
  [integrations/GITHUB.md](integrations/GITHUB.md) is superseded.

## Parked

- Nothing currently parked. The GitHub "Connect GitHub" milestone was superseded on
  2026-10-10; see above.

## Next

- Alerts when something breaks, and a weekly backup of Irreplaceable data (#167). The checker that
  messages the owner about a broken source, a missing Garmin field, an expiring GitHub token or the
  public site being down is live (#252, #253, #254), with its last go-live checks in #257. The
  backup is not. See
  [integrations/CHECKER.md](integrations/CHECKER.md).

## Later (unordered, one per data domain in [PRODUCT.md](PRODUCT.md))

- Computer activity tracking
- Manually recorded iPhone Screen Time
- Mood / energy / focus / stress / meaning tracking
- Weekly personal reviews
- Insights/analysis across domains

This roadmap is intentionally coarse — update it as milestones complete or priorities shift, rather than maintaining detailed task breakdowns here.
