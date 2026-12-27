# Goodreads reading integration

**Status: `currently-reading` built (2026-12-27, #222), local only. The `read` and `to-read`
shelves, the CSV import and going live are #223 to #227.**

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
  shelf, the cover size, everything. Each shelf therefore has its own fixed id
  (`WIDGET_IDS` in the worker). To change any setting, change the id as well.
- An unknown or private profile answers `200` with "widget is not correct".
- A shelf that does not exist answers like an empty one.
- `show_review=0` keeps review text out of the response, so the worker never receives any.
- A cover address holds the Goodreads book id. A size such as `._SX98_` before `.jpg` is
  optional: without it, the image server sends the full-size cover. The worker removes it.
- A book with no cover has a `nophoto` placeholder, which is stored as no cover.
- At most 100 books, and no dates.

### How soon a shelf change shows up

Being measured; see #222.

## How the sync works

`scripts/goodreads/goodreads_sync.py`, standard library only. A run reads the whole shelf,
then replaces the stored one through `replace_reading_shelf(p_shelf, p_books)`, in one
transaction, and then records its time in `sync_runs`. A book that has left the shelf is
deleted, so it stops showing.

Because a short list deletes books, anything less than a full reading of the right shelf
fails the run and changes nothing:

- a response that is not a complete widget;
- a widget for another shelf, profile or `widget_id`;
- a book with no id, title or author;
- anything in the widget the parser does not recognise: another part, a link or text outside
  the known parts, or a link to a book it did not find. Otherwise an error message or renamed
  markup could look like an empty shelf.

An empty `currently-reading` shelf is valid. A shelf of over 100 books would show only the
first 100, which is all the widget sends; nobody reads that many at once. A missing cover never fails a run.

A failed run exits non-zero and leaves `sync_runs` alone. After 3 hours Goodreads is Stale
on Today and on the Sources page, and the public site keeps the last known books.

## What is published

`published.currently_reading`: title, author, cover address and position. An Unpublished
day never affects reading, so this view does not use the shared filter, and
`scripts/verify-published-views.sql` exempts it by name.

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
