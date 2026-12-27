# Railway-hosted Garmin sync

**Status: Operational in Railway production since 2026-09-06**

Railway can run the Garmin worker as a private hourly cron job, so syncing no
longer depends on this computer or Docker Desktop being awake:

```text
Garmin Watch -> Garmin Connect -> Railway cron worker -> hosted Supabase -> published app
```

The worker starts, signs in as the existing app user, refreshes the latest seven
days, writes through Row Level Security, and exits. It does not expose a web
server or public domain. Reprocessing seven days makes missed runs and late
watch uploads self-healing.

## One-time Railway setup

This records how the service was first created. Its build, schedule and volume settings now live in
[`.railway/railway.ts`](#settings-kept-in-the-repo), so change them there and not in the dashboard.

1. Create a Railway project and add a service from the GitHub repository's
   `main` branch.
2. In the service variables, paste the keys from
   `scripts/garmin/railway.env.example`, substituting the two public hosted
   Supabase values from `.env.production`. Enter the app email and password
   directly in Railway's private Variables editor; never commit the password.
3. Attach a persistent volume named `garmin-sync-volume` at `/data`. The worker refuses
   to run on Railway without one, protecting the sessions from disappearing
   with an ephemeral container.
4. Set the service cron schedule to `5 * * * *` (05 minutes past each hour,
   UTC). Leave the start command empty: the Docker image defaults to `sync` and
   exits after completion.
5. Do not generate a Railway domain. This is a private outbound-only job.

The Garmin bearer session is cached locally and gitignored. Do not paste it into
variables, logs, source control, or chat. Install the Railway CLI, authenticate
it, link this folder to the new project/service, then copy the Garmin session
into the volume:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/garmin/upload-railway-state.ps1 -Volume garmin-sync-volume
```

The helper uploads `.garmin-sync/garmin/` to `/data/garmin/`. It never uploads
the Garmin password. The worker signs in to Supabase afresh on every run using
the private Railway app-login variables, avoiding shared refresh-token rotation.

Since 2026-10-11 the service is connected to the repository's `main` branch (Service
→ Settings → Source), so a merge to `main` that changes `scripts/garmin/` redeploys it.
Other merges leave it alone (see [Settings kept in the repo](#settings-kept-in-the-repo)).
`github-sync` and `hevy-sync` have no watch patterns, so every merge rebuilds both; that is
harmless for cron jobs. Because a worker deploys on merge, push any migration it depends on
to hosted **before** merging. A migration that drops something the live worker or app still uses goes
the other way: push it **after** the versions that stopped using it are live.

Check what a service actually built, rather than trusting a green deployment:

```powershell
railway status --json
```

In it, each service's latest deployment has `meta.commitHash` and `meta.reason`; the
hash should match `git log -1 origin/main`, or for `garmin-sync`, `goodreads-sync` and `checker` the last merge
that changed its files: `git log -1 --first-parent origin/main -- scripts/garmin` (or
`scripts/goodreads`, `scripts/checker`). An empty hash means the service has no
repository connection (this is how `garmin-sync` was deployed until 2026-10-11, when a
dashboard **Redeploy** quietly rebuilt the previous upload and shipped none of the new
worker code).

If the connection is lost, or the Railway GitHub app has not been granted repository
access, deploy the checked-out commit directly instead:

```powershell
railway deployment up --service garmin-sync --environment production --detach --yes
```

Railway respects `.gitignore` for its source archive, and `.dockerignore`
independently excludes `.garmin-sync/` plus all local environment files from the
Docker build context. A repository connection is not required for scheduled
execution, only for automatic redeployment from `main`.

## Settings kept in the repo

[`.railway/railway.ts`](../../.railway/railway.ts) holds the source, Dockerfile path, watch
patterns, cron schedule, restart policy and volume of `garmin-sync`, `goodreads-sync` and `checker`. It uses
Railway's Infrastructure as Code, because the older `railway.json` and `railway.toml` files stop
being read on 2027-01-01.

Railway does not read the file when it deploys, so merging a change to it does nothing by itself.
After the merge, from an up-to-date checkout linked to the project (`railway link`), in PowerShell
(in Git Bash the plan stops with a wrong "requires Railway CLI 5.42.1 or newer" error):

```powershell
bun install
railway config plan
railway config apply
```

- **Read the plan first.** It should list only the change you made. Anything else means a setting was
  edited in the dashboard: copy it into the file, or let the apply undo it. Never apply a plan that
  deletes or detaches the Garmin volume, which holds the Garmin session
  (the Goodreads volume holds nothing that cannot be made again, and losing the checker's only
  repeats that day's messages, and drops any "working again" still to come).
- **Only `garmin-sync`, `goodreads-sync` and `checker` are covered.** The file is a named partial, so it cannot
  change or delete `github-sync` or `hevy-sync`. To cover them too, add them to this same file.
- **Variables are not covered.** Credentials stay in Railway, and the file never reads or writes them.
  One of them, `RAILWAY_DOCKERFILE_PATH`, repeats the Dockerfile path, so if the Dockerfile moves,
  change both.

`watchPatterns` limits a worker's rebuilds to changes under its own folder, such as
`scripts/garmin/`. To check it, merge something unrelated and run `railway status --json`: the
`garmin-sync` deployment should keep its earlier `meta.commitHash`.

## Verify and cut over

After a deployment, manually trigger or observe the Railway cron service. A successful log ends with
text like:

```text
Synced 7 Garmin health day(s), 2026-08-31 to 2026-09-06.
Synced 3 recorded activity/activities.
```

Lines about splits and weather follow. A log containing `Failed run, not recorded as a success:`
means the daily summary or the activities could not be fetched or stored; see
[What counts as a Failed run](GARMIN.md#what-counts-as-a-failed-run).

Check that today's health and recorded activities update in the published app.
The old Windows live task is no longer required; Railway owns the production
schedule. Database writes are idempotent if a manual verification run overlaps.

If Railway reports a missing Garmin session, rerun the upload helper. If Garmin
revokes its tokens, run the existing local interactive setup again and re-upload
the refreshed state; never put the Garmin password in Railway. App-authentication
errors should be resolved by checking the two private app-login variables.

## Why the volume matters

Railway containers are replaceable. The attached `/data` volume persists the
Garmin token store and the latest app session between hourly jobs. Railway sets
`RAILWAY_VOLUME_MOUNT_PATH` automatically; the worker checks that both paths are
underneath it before contacting either provider. The app session is replaceable
because the worker signs in again at the start of every run.

## Future jobs on Railway

The same project can host other small ingestion services later—for example
GitHub contribution ingestion (see [RAILWAY_GITHUB.md](RAILWAY_GITHUB.md)), Hevy workout
polling (see [RAILWAY_HEVY.md](RAILWAY_HEVY.md)), scheduled aggregation,
data-quality checks, and notification workers. Give each integration its own
service, least-privilege credentials, schedule, and volume only where persistent
state is actually required. The main web app can remain hosted separately.
