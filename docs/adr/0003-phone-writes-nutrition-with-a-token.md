# The phone writes nutrition with a token and no signed-in user

Macros reach the app from an iPhone Shortcut (#25), which posts daily totals when
MyFitnessPal is closed. Nobody is signed in at that moment. Every other write is made by a
session of the owner's: the app in a browser, or a sync worker that signs in with the
owner's password. We decided (2026-12-27, #238) that the phone instead carries a long random
token, and that the database checks it inside one function, `public.receive_nutrition`,
which can only insert or replace nutrition totals for the token's owner. `POST
/api/nutrition` passes the request to that function as `anon`, with the publishable key.

## Considered options

- **The owner's password in the Shortcut.** A Shortcut stores it as plain text and can be
  shared by accident. It opens everything the workers can reach, and changing it means
  changing every worker.
- **The service-role key on the site, with the token checked in TypeScript.** The key ignores
  row level security, so one mistake in the route would expose every table. It is banned from
  application code ([ARCHITECTURE.md](../ARCHITECTURE.md#roles-and-ownership-policy)).
- **A database user for the phone alone.** It needs a password or a refresh token on the phone,
  a sign-in step in the Shortcut, and policies that let one user write another's rows.

## What a leaked token can do

It **can** replace the nutrition totals of the days let in at that moment, from 7 days
ago to the latest date anywhere on Earth, with other plausible numbers, for as long as it is valid. Nutrition can be
published, so false numbers could show on the public site. The next run of the Shortcut puts
the last 3 days right.

It **cannot** read anything, delete a day, touch an older day or any other table, sign in, or
make another token. Making a new token (`bun run nutrition:token --live`) shuts it out at once.

## Consequences

- **`anon` can run one function that writes.** It is the only one. `receive_nutrition` runs
  with its owner's rights, so any change to it is a security change: run
  `scripts/verify-nutrition.sql` and `scripts/verify-published-views.sql`, which exempts it by
  name.
- **The rules live in the database, not the route.** Anyone with the publishable key can call
  the function directly, so a check made only by the site would protect nothing.
- **Only a hash is stored**, in the `ingestion` schema, which no API role can use. It is a plain
  SHA-256, because 256 random bits cannot be guessed. There is no limit on attempts for the
  same reason.
- **The token is kept out of the logs in two places.** The function answers a refusal instead
  of raising an error, so Postgres does not log it. Text that Postgres cannot read as JSON fails
  before the function runs, and that log line can quote the token, so the route passes on only
  dates and numbers. Someone calling the function directly can still cause such a line, but only
  with a token they already hold. The route logs only an error code.
- **"In the future" means not yet begun anywhere on Earth.** The phone's own date is trusted
  when the owner is abroad, and east of London it can be London's tomorrow. From late morning
  in London, tomorrow's date is therefore let in.
- **This is not a general way in.** Another source needs its own function, token and decision.
  The sync workers keep signing in as the owner: a narrower login for them was turned down in
  #79 ([NON_GOALS.md](../NON_GOALS.md)), and that stands.
