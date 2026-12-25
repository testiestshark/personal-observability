# Railway-hosted GitHub sync

**Status: operational in Railway production since 2026-10-11 ([#77][issue]).** Rests on:

- the first run after deployment, which wrote both accounts' trailing 14 dates;
- the backfill from 2026-01-01, which stored every UTC date for both accounts (no
  gaps, five kinds per date) and no commit rows for the counts-only account;
- the first scheduled run after the tokens were sealed, which exited 0 with a
  counts-only log.

Not exercised: account A had no private repositories at go-live, so whether
`Metadata: read` is enough for A's commit list on private repositories is untested
(see the permissions note in step 1).

Railway runs the GitHub worker as a private hourly cron job, the same shape as the
[Garmin](RAILWAY.md) and [Hevy](RAILWAY_HEVY.md) workers:

```text
GitHub GraphQL API -> Railway cron worker -> hosted Supabase -> published app
```

The worker signs in as the app user, reads each configured account's contribution
counts for the trailing 14 UTC dates (and, for a `full` account, its commit
headlines), writes through Row Level Security, stamps `last_synced_at`, and exits. It
exposes no web server or domain. Design, privacy contract and worker behaviour are
in [GITHUB_MULTI_ACCOUNT.md](GITHUB_MULTI_ACCOUNT.md#the-worker-76).

Secrets (the two GitHub tokens and the app password) are entered only in Railway's
Variables editor, never in chat, files or logs.

## 0. Before any token exists: two-factor

A token is only as safe as the account that can mint it. The bar is the one
[#94][hardening] sets for every account that reaches the data: a passkey or
authenticator app (not SMS or emailed codes), recovery codes kept offline, and a
recovery email that meets the same bar. Confirm each on the account's own security
page, and tick it there too:

- [ ] GitHub account A (github.com/settings/security)
- [ ] GitHub account B
- [ ] Railway, and the email address that can reset it

Recheck each rather than trusting an earlier tick: a token minted behind a weak
account is the whole risk this section exists to close.

## 1. Create the tokens

Create each token while signed in as the account it belongs to (a private window
avoids picking the wrong one). GitHub shows a token exactly once, so paste it
straight into Railway (step 2) and do not save it anywhere else. Railway keeps it
readable until you seal it at the end of step 4, which is when you need it again for
the backfill.

**Account A: fine-grained, read-only.**

1. github.com/settings/personal-access-tokens -> Generate new token.
2. Name `po-github-sync-A-<year it expires>`, resource owner A, expiration
   **Custom, 366 days from today** (see [Expiry](#expiry-366-days-never-none)).
3. Repository access: the repositories whose commit headlines should be kept.
   Repositories left out are invisible to the commit list.
4. Permissions: **Metadata: read** and nothing else. That is the decided scope, and
   the probe showed it is enough for the counts. It did not test the itemised commit
   list, which for private repositories GitHub may only return with
   **Contents: read**. Do not add it pre-emptively: step 3 says how to tell, and
   adding it is the owner's decision.

**Account B: classic, `read:user` only.** Deliberately classic: `read:user` is the one
scope that makes GitHub split private-repository work by type, and fine-grained tokens
have no equivalent ([the probe findings][probe]).

1. github.com/settings/tokens -> Generate new token (classic).
2. Note `po-github-sync-B-<year it expires>`, expiration **Custom, the same date as
   A's** (see [Expiry](#expiry-366-days-never-none)).
3. Scopes: tick `read:user` and **nothing else**. No `repo`, no `user`, no
   `user:email`.

### Expiry: 366 days, never none

366 days is the longest dated expiry GitHub documents for a fine-grained token. It
documents no maximum for a classic token, so B simply gets the same date as A, and
both come up for replacement together.

Do not choose a token that never expires, even where GitHub offers it. The worker
learns the date from a header GitHub sends for a token that expires. Without the
header it leaves the old `token_expires_at` in place, so the app would warn about a
date that no longer means anything.

### Check B's scopes

Do this before relying on the token. Either read them off github.com/settings/tokens,
or ask the API (the token is typed at a hidden prompt, so it does not reach your
shell history):

```powershell
$secret = Read-Host "Account B token" -AsSecureString
$token = [Net.NetworkCredential]::new('', $secret).Password
(Invoke-WebRequest https://api.github.com/user -UseBasicParsing -Headers @{ Authorization = "Bearer $token" }).Headers['X-OAuth-Scopes']
Remove-Variable token, secret
```

The answer must be exactly `read:user`. (Fine-grained tokens send no such header, so
this check is for B only.) If B ever loses the scope, the worker notices by itself: it
stops B's run with "lost the read:user scope" rather than store an undifferentiated
lump over real counts.

## 2. One-time Railway setup

1. In the Railway project add a service named `github-sync` from the GitHub
   repository's `main` branch.
2. Paste the keys from `scripts/github/railway.env.example` into the service's
   Variables.
   - `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` are the public hosted values from
     `.env.production` (the `VITE_` ones).
   - `RAILWAY_DOCKERFILE_PATH=/scripts/github/Dockerfile` makes Railway build this
     image rather than the Garmin or Hevy one.
   - `GITHUB_LOGIN_A` / `GITHUB_LOGIN_B` are the logins the tokens must belong to. A
     mismatch refuses the run before anything is written.
   - `GITHUB_DETAIL_A=full` and `GITHUB_DETAIL_B=counts_only`. The default is
     `counts_only`, so a forgotten setting can only ever store less.
3. **App login: reuse the Garmin service's** rather than keeping a third copy. In the
   `github-sync` Variables editor set

   ```text
   PERSONAL_OBSERVABILITY_APP_EMAIL=${{garmin-sync.PERSONAL_OBSERVABILITY_APP_EMAIL}}
   PERSONAL_OBSERVABILITY_APP_PASSWORD=${{garmin-sync.PERSONAL_OBSERVABILITY_APP_PASSWORD}}
   ```

   Railway's documentation does not say whether a sealed variable can be referenced
   this way. If the Garmin password is sealed and the reference comes up empty, type
   the value in directly instead. Both must be set, or neither: the worker refuses a
   half-configured login.

4. **Tokens: `GITHUB_TOKEN_A` and `GITHUB_TOKEN_B` as sealed variables.** Railway does
   support this (verified against its Variables documentation, 2026-10-11). Paste each
   token as an ordinary variable for now and **seal it only at the end of step 4**
   (three-dot menu -> Seal), once the first run and the backfill have worked. What
   sealing means:
   - The value reaches builds and deployments and is never shown in the UI or
     returned by the API.
   - It is not provided to `railway run` or `railway variables`.
   - It cannot be un-sealed, and cannot be edited through the Raw Editor (use the
     three-dot menu).
   - It is not copied when a service or environment is duplicated, so a duplicate
     starts without the tokens.

   Because a sealed value cannot be read back and the backfill needs the tokens on
   this machine, sealing comes last: a typo found while still unsealed is a quick
   fix, and after sealing it means re-entering the token. [Replacing the
   tokens](#replacing-the-tokens) always enters new values, so sealing does not get
   in the way.

5. Attach a persistent volume at `/data`. The worker refuses to run on Railway
   without one, so that a cached app session cannot vanish with the container. Only
   the mount path matters; the name does not (production's is called `data`).
6. Set the cron schedule to `15 * * * *` (15 minutes past each hour, UTC). Garmin
   runs at `:05` and Hevy at `:17`. Leave the start command empty: the image defaults
   to `sync` and exits when done. Railway skips a scheduled run while the previous
   one is still running, so a stuck run silently blocks later ones.
7. Do not generate a Railway domain. This is a private outbound-only job.

If Railway's GitHub app has not been granted repository access, deploy the
checked-out commit directly, as for Garmin:

```powershell
railway deployment up --service github-sync --environment production --detach --yes
```

## 3. Confirm the first scheduled run

Watch Railway's logs after the next `:15`. A successful run exits 0 and its log is
counts and timings only, one line per account, for example:

```text
Account A (full): wrote 14 day(s) and 37 commit(s) in 5.2s.
Account B (counts_only): wrote 14 day(s) and 0 commit(s) in 2.9s.
```

No login, label, repository name, commit headline or token appears in it. If you see
one, treat it as a bug and revoke the token (see below).

Then check what was stored. These read hosted with `bunx supabase db query --linked`
(confirm `bunx supabase projects list` shows the project as linked first):

```sql
select label, detail, last_synced_at, token_expires_at
from github_accounts order by display_order;

-- B has no commits stored, by construction
select a.label, count(c.*) as commits
from github_accounts a
left join github_commits c on c.account_id = a.id
group by a.label;
```

`last_synced_at` should be within the hour for both accounts, and
`token_expires_at` should be the expiry date chosen in step 1.

Then check A's commit list, since that is the part the probe did not cover:

```sql
select count(*) as commits, max(local_day) as latest
from github_commits;
```

If A has pushed to a private repository in the last two weeks and `commits` is zero
or misses it, the token cannot read that history. Note it on #77 and ask the owner
whether A's token gets **Contents: read**; do not widen it on your own.

## 4. Backfill the history

The scheduled run only refetches the trailing 14 UTC dates. Load everything since
2026-01-01 once, from this machine, against hosted. The tokens are not on this
machine yet: copy each from the Railway Variables editor (still unsealed) and paste
it at a hidden prompt into the **current PowerShell session only**, not into
`.env.local`:

```powershell
function Read-Secret($prompt) { [Net.NetworkCredential]::new('', (Read-Host $prompt -AsSecureString)).Password }

$env:SUPABASE_URL = "<VITE_SUPABASE_URL from .env.production>"
$env:SUPABASE_PUBLISHABLE_KEY = "<VITE_SUPABASE_PUBLISHABLE_KEY from .env.production>"
$env:GITHUB_LOGIN_A = "<account A login>"; $env:GITHUB_DETAIL_A = "full"
$env:GITHUB_LABEL_A = "<the GITHUB_LABEL_A set in Railway>"
$env:GITHUB_LOGIN_B = "<account B login>"; $env:GITHUB_DETAIL_B = "counts_only"
$env:GITHUB_LABEL_B = "<the GITHUB_LABEL_B set in Railway>"
$env:GITHUB_TOKEN_A = Read-Secret "Account A token"
$env:GITHUB_TOKEN_B = Read-Secret "Account B token"

docker compose -f docker-compose.github.yml run --rm github-sync setup      # hosted app login, prompted
docker compose -f docker-compose.github.yml run --rm github-sync backfill

Remove-Item Env:GITHUB_TOKEN_A, Env:GITHUB_TOKEN_B
Remove-Item -Recurse -Force .github-sync   # the cached hosted session
```

Do not pass `--env-file .env.local`: its Supabase values point at the local stack.
Compose reads the variables above from the session, which is also why nothing is
written to disk. Set the labels to what Railway has: the worker writes the configured
label onto the account row on every run, so an empty one would reset it to
"Account A" until the next scheduled run.

Backfill is idempotent and resumable. It skips dates already stored except the
trailing 14, and GitHub's rate limit stops it with what was written kept: rerun after
the limit resets and it carries on.

**Now seal `GITHUB_TOKEN_A` and `GITHUB_TOKEN_B`** in Railway, and redeploy so the
next run uses the sealed values. Afterwards, `github_daily_contributions` should
hold five rows (one per kind) for every UTC date since 2026-01-01 for each account:

```sql
select a.label, count(distinct d.local_day) as days,
       min(d.local_day) as first_day, max(d.local_day) as last_day
from github_accounts a
join github_daily_contributions d on d.account_id = a.id
group by a.label;
```

## 5. What to record on #77

Tick the issue's boxes only for what was observed: the service and schedule, the
sealed variables, the first run's log (counts only) and the backfill. The two-factor
checks in step 0 belong on #94 as well.

## Replacing the tokens

Replace both on the same day, before the earlier of the two expires. Creating,
pasting and deleting tokens is the owner's step; an agent can run the queries. Why
the two tokens differ is in [NON_GOALS.md](../NON_GOALS.md).

The Sources page warns from 14 days before a token expires. A message sent to the
owner from 7 days before is planned in [#167][alerts]; until that ships, keep a
calendar reminder as well.

### Note what is there now

Run both queries with `bunx supabase db query --linked` and keep the results, to
compare with afterwards:

```sql
select label, detail, last_synced_at, token_expires_at
from github_accounts order by display_order;

-- Every GitHub day with an Unsplit contribution. Normally no rows.
select a.label, d.local_day, d.count
from github_daily_contributions d
join github_accounts a on a.id = d.account_id
where d.kind = 'unsplit' and d.count > 0
order by a.display_order, d.local_day;
```

Then, signed in as account A, open the current token at
github.com/settings/personal-access-tokens and note its **repository access** and
**permissions**. The new token must match both: new commits in a private repository
that is left out never reach the commit list, and can turn up as an **Unsplit
contribution**.

### Create both tokens and put them in Railway

Make new tokens rather than regenerating the old ones, so the old ones stay available
until the new ones are proven. For each account, A then B:

1. Create the token as in [Create the tokens](#1-create-the-tokens), signed in as
   that account. For A, use the repository access and permissions you just noted. For
   B, tick `read:user` and nothing else, and [check its scopes](#check-bs-scopes)
   now: the variable is already sealed, so the token cannot be read back from Railway
   once pasted.
2. In Railway, open `github-sync` -> Variables -> `GITHUB_TOKEN_A` (or
   `GITHUB_TOKEN_B`) -> three-dot menu -> Edit, and paste the new value. A sealed
   variable stays sealed; it cannot be changed from the Raw Editor.

Railway holds both edits as staged changes. **Review and deploy them**: until then
the worker keeps using the old tokens.

### Confirm after the next Worker run

The worker runs at `:15` past each hour. After the first run that follows the deploy:

- [ ] The run's log has a "wrote 14 day(s)" line for both accounts and no error. If
      not, see [What a failed run looks like](#what-a-failed-run-looks-like).
- [ ] Run the first query above again. For **both** accounts `last_synced_at` is after
      the deploy and `token_expires_at` is the new date.
- [ ] Run the second query again. It shows no row that was not there before. A new row
      for account A means its new token is missing a repository: compare it with the
      old one. Account B never gets a row, because its run fails instead; it can only
      notice once B has private activity, so the scope check on its token is the real
      proof.

If an account still shows the old expiry date:

- `last_synced_at` did not move either: the run failed. Read its log.
- `last_synced_at` moved: the new value was not deployed, or the new token has no
  expiry date.

Do not delete that account's old token until this is resolved.

### Delete the old tokens

Only once every check above passes, delete each old token on GitHub: A at
github.com/settings/personal-access-tokens, B at github.com/settings/tokens. Check the
name and expiry date first, so the new one is not deleted by mistake. The next run
should still succeed for both accounts.

### If a token expires first

An expired token is not data loss: the trailing 14 dates are refetched, so a gap of
up to about two weeks heals on the first good run. Past that, run the backfill in
[Backfill the history](#4-backfill-the-history) again. A sealed token cannot be read
back for that, so run it while the new token is still to hand.

## If a token leaks

A token is read-only. Account A's can read repository metadata; account B's can read
the profile's private contribution _counts_ and nothing named (the exposure audit in
[the probe findings][probe] found no repository, organisation or email readable).
It still gets revoked at once:

1. **Revoke first**, before working out how it leaked. GitHub: A at
   github.com/settings/personal-access-tokens, B at github.com/settings/tokens ->
   Delete. This is immediate and the worker simply fails until step 3.
2. Look for use you did not make: the account's security log at
   github.com/settings/security-log.
3. Create a replacement and put it in Railway, as in
   [Replacing the tokens](#replacing-the-tokens), for that account only.
4. Find where it was exposed (a log, a message, a file) and remove it there too. A
   token that reached this public repository, an issue or a PR is an incident for the
   repository's security process, not for a public issue: see
   [CLAUDE.md](../../CLAUDE.md#public-repository).
5. If the Railway account itself may be compromised rather than one token, treat every
   variable in the project as leaked, not just these two, and rotate them all.

## What a failed run looks like

A failed run exits non-zero and does not stamp that account's `last_synced_at`, so
its data just goes stale. Dates written before the failure are kept: each date is
written as it is read, and nothing is rolled back. One account failing does not stop
the other, but the run still exits non-zero.
There is no alerting. Read the Railway log; each failure names the account by slot
letter:

- `GitHub request failed (HTTP 401)`: the token expired or was revoked. [Replace
  it](#replacing-the-tokens).
- `belongs to a different GitHub login than GITHUB_LOGIN_x`: the token was pasted into
  the wrong slot, or belongs to the wrong account. Nothing was written.
- `lost the read:user scope` (account B): remake B's token with `read:user` ticked.
- `rate limit`: GitHub's limit was nearly spent. Whatever was written is kept. The
  next hourly run refetches the trailing 14 dates; only `backfill` resumes an older
  gap.
- `Railway requires a persistent volume`: the volume is missing or not at `/data`.
- App sign-in errors: check the two `PERSONAL_OBSERVABILITY_APP_*` variables, and the
  reference to the Garmin service if you used one.
- `No GitHub accounts are configured`: the token and login variables are missing from
  this service (a duplicated service does not copy sealed ones).
- `GITHUB_LOGIN_x is set but GITHUB_TOKEN_x is empty`, or the reverse: half of a pair
  is missing. The run refuses rather than silently skipping the account.
- `is a different GitHub user than this token`: the stored row for that login belongs
  to another GitHub user, so the token or login is pasted against the wrong account.
  Nothing was written.
- Anything else names an exception type only; rerun by hand (the step 4 block, with
  `sync` in place of `backfill`) and compare.

[issue]: https://github.com/testiestshark/personal-observability/issues/77
[hardening]: https://github.com/testiestshark/personal-observability/issues/94
[alerts]: https://github.com/testiestshark/personal-observability/issues/167
[probe]: GITHUB_MULTI_ACCOUNT.md#decisions-2026-10-10-20
