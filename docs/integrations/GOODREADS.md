# Goodreads reading integration

**Status: `currently-reading` (#222) and `read` (#223) built on 2026-12-27, local only. The CSV
import, re-reads and removals, the `to-read` shelf and going live are #224 to #227.**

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
  a shelf of over 100 books a new finish is among those sent.
- A rating is five star images, each full, empty or a quarter, half or three quarters full,
  because Goodreads has had quarter stars since October 2026. Five empty stars mean unrated,
  which is stored as no rating.

### How soon a shelf change shows up

Expected at the worker's next hourly run, because each request uses a new `widget_id`. This
rests on one test, with a book taken off a shelf.

#222 planned one fixed id per shelf. Measured on 2026-12-27:

- the fixed id still listed the book 8 minutes later, when the measuring stopped. How long
  Goodreads keeps a saved list is not known;
- other parameters, added or changed, made no difference;
- an id that had never been used was right on the first try, 80 seconds after the change.

## How the sync works

`scripts/goodreads/goodreads_sync.py`, standard library only. A run reads both shelves in
full, then stores them through `sync_reading_shelves(p_shelves, p_day)`, in one transaction,
and then records its time in `sync_runs`.

- A book that has left `currently-reading` unfinished is deleted, so it stops showing.
- A book on `read` with no Read-through gets one. `p_day`, the Local day of the run, is its
  Finish date.
- The date is left unknown when the book may have been there all along, unless the last sync
  saw it being read. That is at the first sync, which is the one with no stored book on
  `read`, and, once the shelf has reached 100 books, at the end of the list after every book
  already known. There, an older book moves up when another leaves.
- Nothing is removed for leaving `read`, however long the shelf is. #225 adds removals, and a
  second Read-through for a book read again. Until then a book read again keeps its first one.

Two limits. If the very first sync finds `read` empty, the next one still counts as the first,
so a book then finished without ever being seen on `currently-reading` has an unknown date. On
a shelf of over 100, the order relies on Goodreads' own read dates: a book finished without one
may not be sent at all, and an old book newly given a recent one is dated by the sync.

Because a short list deletes books or misses them, anything less than a full reading of the
right shelves fails the run and changes nothing:

- a response that is not a complete widget;
- a widget for another shelf, profile or `widget_id`;
- a book with no id, title or author, or a rating that is not five known stars;
- an empty `read` shelf when finished books are stored;
- anything in the widget the parser does not recognise: another part, a link or text outside
  the known parts, or a link to a book it did not find. Otherwise an error message or renamed
  markup could look like an empty shelf.

An empty `currently-reading` shelf is valid. A shelf of over 100 books would show only the
first 100, which is all the widget sends; nobody reads that many at once. A missing cover never fails a run.

A failed run exits non-zero and leaves `sync_runs` alone. After 3 hours Goodreads is Stale
on Today and on the Sources page, and the public site keeps the last known books.

## What is published

`published.currently_reading`: title, author, cover address and position. An Unpublished
day never affects reading, so the reading views do not use the shared filter, and
`scripts/verify-published-views.sql` exempts each by name.

`published.finished_books`, one row for each Read-through: Finish date, title, author, cover
address, rating and Goodreads' book id. `/reading` shows them all, and the home page's day log
shows each on its Finish date. The book id makes the link to the book's page. It is the same
for everyone, unlike the review id.

Covers load from Goodreads' image server in the visitor's browser, with no referrer. A
plain tile with the title stands in for one that is missing or does not load.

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
[LOCAL_DEV.md](../LOCAL_DEV.md). Railway variables are listed in
`scripts/goodreads/railway.env.example`.

After a migration or policy change, run `scripts/verify-reading-rls.sql` and
`scripts/verify-published-views.sql` as described in
[ARCHITECTURE.md](../ARCHITECTURE.md#roles-and-ownership-policy).
