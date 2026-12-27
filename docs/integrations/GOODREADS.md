# Goodreads reading integration

**Status: `currently-reading` (#222), `read` (#223), the CSV import (#224), re-reads and
removals (#225), `to-read` (#226) and removal after two syncs (#236) built on 2026-12-27, local only. Going live is #227.**

Goodreads is the source of truth for what the owner reads. Terms follow
[CONTEXT.md](../../CONTEXT.md).

```text
Goodreads shelf -> public shelf widget -> hourly worker -> Supabase -> public site
```

The agreed design for the whole domain is in the design comment on
[#165](https://github.com/testiestshark/personal-observability/issues/165). Goodreads has
no API for this and no RSS any more, and automating a login was rejected.

## The profile id is private

The owner's Goodreads profile id is configuration (`GOODREADS_PROFILE_ID`): never in this
repository, an issue or a log. The worker's errors leave out both the id and what Goodreads
sent. A review id leads to the profile, so it is stored but never published.

## The widget

`https://www.goodreads.com/review/custom_widget/<profile id>` answers without a login, as
JavaScript that holds escaped HTML. Probed on 2026-12-27 against public profiles:

- **It remembers the first settings it sees for a `widget_id`** and ignores later ones: the
  shelf, the cover size, everything. It saves the list of books too (see below). The worker
  therefore makes up a new id for every request.
- An unknown or private profile answers `200` with "widget is not correct".
- A shelf that does not exist answers like an empty one.
- `show_review=0` keeps review text out of the response, so the worker never receives any.
- A cover address holds the Goodreads book id. A size such as `._SX98_` before `.jpg` is
  optional: without it, the image server sends the full-size cover. The worker removes it.
- A book with no cover has a `nophoto` placeholder, which is stored as no cover.
- At most 100 books, and no dates.
- `sort` and `order` work. The worker asks for `read` by `date_read`, most recent first, so that on
  a shelf of over 100 books a new finish is among those sent. It asks for `to-read` by
  `date_added`, newest first, which is also the order the site shows.
- `show_rating=0` keeps the owner's star ratings out of it too. They are not wanted anywhere
  in the app ([NON_GOALS.md](../NON_GOALS.md)).

### How soon a shelf change shows up

Expected at the worker's next hourly run, because each request uses a new `widget_id`. This
rests on one test, with a book taken off a shelf.

#222 planned one fixed id per shelf. Measured on 2026-12-27:

- the fixed id still listed the book 8 minutes later, when the measuring stopped. How long
  Goodreads keeps a saved list is not known;
- other parameters, added or changed, made no difference;
- an id that had never been used was right on the first try, 80 seconds after the change.

## How the sync works

`scripts/goodreads/goodreads_sync.py`, standard library only. A run reads the three shelves in
full, then stores them through `sync_reading_shelves(p_shelves, p_day)`, in one transaction,
and then records its time in `sync_runs`.

- A book is on one shelf. If two lists hold it, the one further along wins: `read`, then
  `currently-reading`, then `to-read`.
- A book on no shelf is removed only at the second sync in a row that misses it (#236). The
  first one leaves it on the shelf it was on (`missing_at_last_sync`), a wanted one last, in case
  Goodreads takes a book off one shelf before showing it on another. That has not been seen to
  happen, but a deleted Finish date is hard to get back. So a removed book shows for about an
  hour longer. Failed runs do not count, and two runs started close together do.
- A book missing from `currently-reading` that was never finished is then deleted.
- A book missing from `to-read` is deleted too, but only when Goodreads sent fewer than 100. A
  list of 100 may be cut short, so a stored book missing from it is kept, after the others,
  until it is started, finished or the list is shorter again. One that a shorter list has already
  missed does not get this protection, and neither does one missing from `read`.
- A finished book put back on `to-read` is shown there, and keeps its Read-throughs.
- A book on `read` with no Read-through gets one. `p_day`, the Local day of the run, is its
  Finish date.
- A book that was being read when last seen, and that is now on `read`, gets a new Read-through even
  if it has one already. The earlier one keeps its date. One that comes straight from `to-read`
  gets no second one, because it may only have been put back.
- A finished book that goes back to `currently-reading` within 7 days of its latest Finish date
  loses that Read-through, as a finish marked by mistake. The 7th day counts. Only a date the
  sync recorded (`dated_by_sync`) can be undone, never an unknown one or one from an export.
- The date is left unknown when the book may have been there all along, unless it was stored on
  another shelf. That is at the first sync, which is the one with no stored Read-through,
  and, once the shelf has reached 100 books, at the end of the list after every book
  already known. There, an older book moves up when another leaves.
- A finished book on no shelf for two syncs is deleted with its Read-throughs while Goodreads lists
  fewer than 100 books on `read`. At 100 it is kept, because it may only have dropped off the
  end of the list. This includes a book taken off `currently-reading` during a second reading.

Some limits. A re-read that is given up and put back on `read` looks the same as one that was
finished, so it gets a second Read-through. A finished book moved to another
exclusive shelf is on no shelf the worker reads, so it is deleted after two syncs. So is a book put back on a
`to-read` shelf of 100 or more, if Goodreads leaves it out of the 100 it sends. If the very first sync finds `read` empty, the next one still counts as the first,
so a book then finished without ever being seen on `currently-reading` has an unknown date. On
a shelf of over 100, the order relies on Goodreads' own read dates: a book finished without one
may not be sent at all, and an old book newly given a recent one is dated by the sync.

A book moved between two requests could be on no list. The worker therefore reads
`to-read` and `currently-reading` again at the end, and the run fails if their books have changed.

Because short lists delete books or miss them, anything less than a full reading of the
right shelves fails the run and changes nothing:

- a response that is not a complete widget;
- a widget for another shelf, profile or `widget_id`;
- a book with no id, title or author;
- an empty `read` shelf when finished books are stored, unless all of them are being read or wanted
  again, or were already missing at the last sync;
- anything in the widget the parser does not recognise: another part, a link or text outside
  the known parts, or a link to a book it did not find. Otherwise an error message or renamed
  markup could look like an empty shelf.

An empty `currently-reading` or `to-read` shelf is valid. A
`currently-reading` shelf of over 100 would show only the first 100, which is all the widget sends;
nobody reads that many at once. A missing cover never fails a run.

A failed run exits non-zero and leaves `sync_runs` alone. After 3 hours Goodreads is Stale
on Today and on the Sources page, and the public site keeps the last known books.

## What is published

`published.currently_reading`: title, author, cover address and position. An Unpublished
day never affects reading, so the reading views do not use the shared filter, and
`scripts/verify-published-views.sql` exempts each by name.

`published.finished_books`, one row for each Read-through: Finish date, title, author, cover
address and Goodreads' book id. `/reading` shows them all, and the home page's day log
shows each on its Finish date. The book id makes the link to the book's page. It is the same
for everyone, unlike the review id.

`published.want_to_read`: title, author, cover address, Goodreads' book id and position. Only
`/reading` shows it, below the finished books.

Covers load from Goodreads' image server in the visitor's browser, with no referrer. A
plain tile with the title stands in for one that is missing or does not load.

## Importing past Finish dates

The widget sends no dates, so a book already on `read` at the first sync has none. They come
from a Goodreads export: _My Books_ > _Import and export_ > _Export Library_. The import is
also how a wrong date is corrected: fix it on Goodreads, export again and import again.

```powershell
bun run goodreads:setup                    # once, to sign in to the app
bun run goodreads:import <path to the .csv>
```

Run the sync first, so the books are stored. Add `--live` to write to the hosted database, after
`bun run goodreads:setup:live` once and after the reading tables exist there (#227). The
command says which database it writes to, taken from the address it uses.

- Only finished books are read, and only their book id, title, author and `Date Read`. The
  ratings, reviews and private notes in the file are never stored or printed.
- A book is matched by its book id. One left over is matched by title and author, ignoring the
  series the export adds to a title, and only if exactly one book fits.
- The date replaces the Finish date of the latest Read-through, and the sync then never undoes
  it. A blank date, or the one already stored, changes nothing.
- A book is never added. One in the export that is not stored as finished is listed; the sync
  adds it, and a second import then dates it.
- The command ends with the finished books that still have no date.
- `*.csv` is gitignored, so an export cannot be committed by accident.

Checked on 2026-12-27 against the owner's real export:

- all 58 finished books in it matched by book id, so the ids in cover addresses are the ids in
  the export;
- **a date with only a month on Goodreads is exported as the 1st of that month.** The import
  cannot tell it from a real one, so it lists every date on a 1st. Set the day on Goodreads if it matters;
- a book read twice can have a date on the site and still be blank in the export, when its other
  reading has none.

Use a new export: an old one brings back the dates it was made with.

## Running the worker locally

With local Supabase running and `GOODREADS_PROFILE_ID` in `.env.local` (the number in the
address of the Goodreads profile page):

```powershell
docker compose --env-file .env.local -f docker-compose.goodreads.yml run --rm goodreads-sync setup
docker compose --env-file .env.local -f docker-compose.goodreads.yml run --rm goodreads-sync sync
docker compose --env-file .env.local -f docker-compose.goodreads.yml run --rm goodreads-sync test
```

`setup` signs in to the app once and keeps the session in `.goodreads-sync/` (gitignored).
For the local dev account, the email is `DEV_LOGIN_EMAIL` and the password is in
[LOCAL_DEV.md](../LOCAL_DEV.md).

## Running the worker on Railway

The `goodreads-sync` service runs `sync` at 35 minutes past each hour (UTC). Its build, schedule and
volume are in `.railway/railway.ts`; change them as described in
[RAILWAY.md](RAILWAY.md#settings-kept-in-the-repo).

The reading migrations are on hosted since 2026-12-27. The first run waits for the owner to enter the
app login and profile id (#227); until then every run fails and stores nothing.

Variables are set in Railway, from `scripts/goodreads/railway.env.example`. Enter the app password
and the profile id directly in its Variables editor. The worker signs in afresh on each run, so there is no session
to upload.

To check a run, read `railway logs --service goodreads-sync --lines 50`, then the "Last synced" time
for Goodreads on the Sources page. The first good run makes the books public if the owner has
publishing on.

## After a database change

After a migration or policy change, run `scripts/verify-reading-rls.sql` and
`scripts/verify-published-views.sql` as described in
[ARCHITECTURE.md](../ARCHITECTURE.md#roles-and-ownership-policy).
