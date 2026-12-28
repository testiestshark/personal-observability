# The checker

**Status: built (#252, #253), not live. Going live is #257.**

A small worker that messages the owner when something has stopped working, so that nobody has to
open the app to notice. The agreed design is in the comment of 2026-12-27 on
[#167](https://github.com/testiestshark/personal-observability/issues/167). Terms follow
[CONTEXT.md](../../CONTEXT.md).

```text
sync_runs, daily_health_metrics, github_accounts
          -> hourly checker -> ntfy -> the owner's phone
                            -> ping service -> an email if the pings stop
```

The code is `scripts/checker/checker.py`, standard library only. It signs in as the owner, so Row
Level Security applies to what it reads. The backup is the exception: see [BACKUP.md](../BACKUP.md).

## What it checks

| Problem               | Message when                                                                                                                                                                                         | Checked      |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| Broken source         | Garmin, Hevy, GitHub or Goodreads has had no good **Worker run** for 24 hours or more, or has never had one                                                                                          | Each morning |
| Missing Garmin field  | Steps, resting heart rate, sleep or **Calories expended** is empty on each of the last 3 ended **Local days**, and was present on most (8 or more) of the 14 before; then until it has a value again | Each morning |
| GitHub token expiring | A **GitHub account**'s token expires within 7 days, or has expired                                                                                                                                   | Each morning |
| Backup                | The newest is over 8 days old, or a table is empty or weigh-ins fell by over 10% since the one before                                                                                                | Each morning |

A quiet day, an old **Device sync** and missing nutrition never give a message.

**Broken source.** It looks only at when each source last had a good Worker run. The 24 hours are for
messages only: the app's **Stale** label keeps its own 3 hours.

**Missing Garmin field.** Garmin can rename a field, and runs then succeed while the value vanishes.

- Each of the 3 days must have other data from the watch: steps, resting heart rate, sleep or active
  calories. Without it the watch has probably just not synced. Food, VO2 max and Calories expended
  do not count as that data, because they can be there without the watch being worn.
- Once missing, a field stays missing until an ended day has a value again. The 14 days are those
  before the value vanished, so a long gap does not turn into a false "working again".
- Not wearing the watch at night for 3 days can give a false message about sleep. That is accepted.
- It reads the last 365 days, so a field empty for about a year stops being reported, with a
  false "working again". Stop watching a field that is gone for good.

**GitHub token expiring.** It compares London dates, so the first message comes 7 days before the
expiry date whatever the time of day. It continues after the token has expired, until the `github-sync`
worker records a later date. A token with no recorded expiry gives no message. The
account's label is sent to ntfy, so keep it neutral.

**Backup.** It also makes the backup, once a week. See [BACKUP.md](../BACKUP.md).

## When it sends a message

- The worker runs hourly. The first run from 08:00 London time does the morning check, once per
  **Local day**. If that run is missed, the next one that day does it.
- A problem gives one message a day until it is fixed, then one "working again" at the next
  morning check. There is no "all fine" message.
- A message ntfy refuses is tried again an hour later, or the next morning if the day has ended. The check is done afresh, so what is
  sent is still true: a problem that has cleared by then is not reported.
- A message names the source or field and how long it has been, or the GitHub account's label and the
  expiry date, or what is wrong with the backups, and nothing else.

What was sent is kept in a small state file on the worker's volume. Each run reads
and saves it before it sends anything. If either fails, nothing is sent and the run fails, because the
alternative is the same message every hour.

## The ping

At the end of a completed run the checker calls an outside service, which emails the owner after 24
hours without a call. That covers what the checker cannot report itself: that it has stopped, or that
ntfy no longer takes its messages.

- It pings only when every check due so far has finished and ntfy took every message. Finding a
  problem does not stop it.
- An unfinished morning check also withholds the pings overnight, until the next one finishes. Otherwise
  the pings between midnight and 08:00 would restart the 24 hours each day, and the email would
  never come. A new checker therefore first pings after its first morning check.
- A broken ntfy topic is noticed only once there is a message to send.

## Secrets

`NTFY_TOPIC` is a secret, because anyone who knows a topic can read it, and so is
`CHECKER_PING_URL`. They are configuration only. Errors give a status or the type of the error, never
its text, which could quote an address.

## Adding a source or a check

A new source needs a line in `SOURCES` in `checker.py`, or nothing watches it. Another Garmin field to
watch needs one in `GARMIN_FIELDS`.

For another kind of problem, write a function that returns every current `Problem` of its kind, and add it to the list of checks in
`morning_checks()` as a `Check`. Repeats, "working again", retries and the ping then work as above. A problem's
`name`, `detail` and `cleared` are sent to ntfy, so keep personal data out of them. `cleared` replaces "working again" where that would
not be true. If a check cannot find
out, it must raise: returning no problems means "working again".

## Running it locally

Needs Docker, local Supabase (`bun run local`) and, in `.env.local`, `NTFY_TOPIC`: a long random name.
To see the messages, subscribe to it in the ntfy app.

```powershell
bun run checker:run            # one run, signed in as the local dev account
bun run checker:test-message   # send a test message now
bun run checker:test           # the unit tests, in the image Railway builds
```

- Before 08:00, or when that day's check is done, a run has nothing to check. Delete
  `.checker/` (gitignored), which holds the state and any local backups, to have it check again.
- Local data is a copy, so its Worker runs are usually old and every source is reported.
- To see a token message, set `token_expires_at` in the local `github_accounts` to a date under 7 days
  away.
- A local backup needs a local key, from `bun run backup:key`. Without one, the run reports that none has been made.
- Without `CHECKER_PING_URL` a local run says that no ping was sent. Never put the live address there: a
  local ping would hide that the live checker has stopped.

`checker:test-message` sends to whichever topic is in `.env.local`, so it can test the live one too.

## Running it on Railway

The `checker` service runs at 2 minutes past each hour (UTC). Its build, schedule and volume are in
`.railway/railway.ts`; apply them as described in [RAILWAY.md](RAILWAY.md#settings-kept-in-the-repo).
Variables are set in Railway, from `scripts/checker/railway.env.example`.

To check a run, read `railway logs --service checker --lines 50`.

## Upgrading on purpose

The image is pinned by digest in `scripts/checker/Dockerfile`, and there are no packages. To move it,
get the current digest, put it in the `FROM` line and run `bun run checker:test`:

```powershell
docker buildx imagetools inspect python:3.13-slim
```
