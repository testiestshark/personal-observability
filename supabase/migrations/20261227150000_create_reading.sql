-- Reading (#222): the books on the owner's Goodreads shelves, and the first published view
-- of them. Only `currently-reading` is synced so far. See docs/integrations/GOODREADS.md.

create table public.books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Goodreads' id for the owner's copy of the book, which every book on a shelf has. It
  -- leads to the owner's profile, so it is never published.
  goodreads_review_id text not null,
  -- Read from the cover address, so a book with no cover has none.
  goodreads_book_id text,
  -- A book is on exactly one of Goodreads' main shelves.
  shelf text not null,
  -- The book's place on its shelf as Goodreads lists it, from 0.
  position integer not null,
  title text not null,
  author text not null,
  cover_url text,
  created_at timestamptz not null default now(),
  synced_at timestamptz not null default now(),

  constraint books_owner_review_key unique (user_id, goodreads_review_id),
  constraint books_shelf_known check (shelf in ('currently-reading')),
  constraint books_position_valid check (position >= 0),
  constraint books_title_not_blank check (btrim(title) <> ''),
  constraint books_author_not_blank check (btrim(author) <> ''),
  constraint books_cover_url_https check (cover_url like 'https://%')
);

-- No separate user_id index: the unique constraint already leads with it.

alter table public.books enable row level security;
revoke all on public.books from public, anon, authenticated;
grant select, insert, update, delete on public.books to authenticated;

create policy "Users can read their own books"
  on public.books for select
  to authenticated
  using (user_id = auth.uid());

create policy "Users can insert their own books"
  on public.books for insert
  to authenticated
  with check (user_id = auth.uid());

create policy "Users can update their own books"
  on public.books for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "Users can delete their own books"
  on public.books for delete
  to authenticated
  using (user_id = auth.uid());

-- Makes the caller's stored shelf match the list given, in one transaction: a list that
-- cannot be stored changes nothing. A book already stored keeps its id, and one no longer
-- in the list is deleted.
create function public.replace_reading_shelf(p_shelf text, p_books jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  stored integer;
begin
  if owner_id is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- Without this, a missing list would read as an empty shelf and delete every book.
  if p_shelf is null or p_books is null or jsonb_typeof(p_books) <> 'array' then
    raise exception 'a shelf and a list of books are required' using errcode = '22023';
  end if;

  insert into public.books as stored_books
    (user_id, goodreads_review_id, goodreads_book_id, shelf, position, title, author, cover_url)
  select owner_id, item.book ->> 'goodreads_review_id', item.book ->> 'goodreads_book_id',
         p_shelf, item.place - 1, item.book ->> 'title', item.book ->> 'author',
         item.book ->> 'cover_url'
  from jsonb_array_elements(p_books) with ordinality as item (book, place)
  on conflict (user_id, goodreads_review_id) do update
    set goodreads_book_id = excluded.goodreads_book_id,
        shelf = excluded.shelf,
        position = excluded.position,
        title = excluded.title,
        author = excluded.author,
        cover_url = excluded.cover_url,
        synced_at = now();
  get diagnostics stored = row_count;

  delete from public.books
  where user_id = owner_id
    and shelf = p_shelf
    and not exists (
      select 1 from jsonb_array_elements(p_books) as item (book)
      where item.book ->> 'goodreads_review_id' = books.goodreads_review_id
    );

  return stored;
end
$$;

revoke all on function public.replace_reading_shelf(text, jsonb) from public, anon;
grant execute on function public.replace_reading_shelf(text, jsonb) to authenticated;

-- The Goodreads worker records its Worker runs too. Grants and RLS are unchanged.
alter table public.sync_runs
  drop constraint sync_runs_source_known;

alter table public.sync_runs
  add constraint sync_runs_source_known
    check (source in ('hevy', 'garmin', 'github', 'goodreads'));

-- See 20261225150000 for how the published schema works, and why the view runs with its
-- owner's rights. Adding a column here publishes it.
--
-- It does not leave out Unpublished days, on purpose: they never affect reading (#165).
-- scripts/verify-published-views.sql exempts this view from that check by name.
create view published.currently_reading
with (security_barrier = true, security_invoker = false)
as
select books.position, books.title, books.author, books.cover_url
from public.books as books
join publishing.published_owner as owner on owner.user_id = books.user_id
where books.shelf = 'currently-reading';

comment on view published.currently_reading is
  'Public: the books the published owner is reading. Readable by anyone.';

revoke all on published.currently_reading from public, anon, authenticated;
grant select on published.currently_reading to anon;
