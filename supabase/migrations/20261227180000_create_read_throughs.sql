-- Finished books (#223): the `read` shelf, a record of each Read-through, and the published
-- view behind /reading and the day log. See docs/integrations/GOODREADS.md.

alter table public.books
  drop constraint books_shelf_known;

alter table public.books
  add constraint books_shelf_known check (shelf in ('currently-reading', 'read')),
  -- Goodreads rates in quarter stars. An unrated book has no rating, which is not 0.
  add column rating numeric(3, 2),
  add constraint books_rating_valid
    check (rating between 0.25 and 5 and rating * 4 = trunc(rating * 4));

create table public.read_throughs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  -- The Finish date, a Local day. Null means it is not known, and it is never guessed.
  finished_on date,
  created_at timestamptz not null default now()
);

create index read_throughs_user_id_idx on public.read_throughs (user_id);
create index read_throughs_book_id_idx on public.read_throughs (book_id);

alter table public.read_throughs enable row level security;
revoke all on public.read_throughs from public, anon, authenticated;
grant select, insert, update, delete on public.read_throughs to authenticated;

-- A foreign key check bypasses RLS, so the write policies also require the book to be
-- visible to the caller, which RLS limits to their own.
create policy "Users can read their own read-throughs"
  on public.read_throughs for select
  to authenticated
  using (user_id = auth.uid());

create policy "Users can insert their own read-throughs"
  on public.read_throughs for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.books book where book.id = book_id)
  );

create policy "Users can update their own read-throughs"
  on public.read_throughs for update
  to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.books book where book.id = book_id)
  );

create policy "Users can delete their own read-throughs"
  on public.read_throughs for delete
  to authenticated
  using (user_id = auth.uid());

-- Replaced by one function for every shelf: a run stores all of them or none.
drop function public.replace_reading_shelf(text, jsonb);

-- Stores the caller's shelves as Goodreads lists them now, in one transaction: anything
-- that cannot be stored changes nothing. `p_shelves` holds a list of books for each shelf,
-- and `p_day` is the Local day of the run, which a book new to `read` was finished on.
create function public.sync_reading_shelves(p_shelves jsonb, p_day date)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  -- The most books the widget sends: `num_books` in the worker, which must match.
  widget_limit constant integer := 100;
  current_shelf text;
  read_books jsonb := p_shelves -> 'read';
  first_sync boolean;
  may_be_cut_short boolean;
  last_known integer;
  was_reading text[];
  left_reading uuid[];
begin
  if owner_id is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- Without this, a missing list would read as an empty shelf.
  if p_day is null
     or jsonb_typeof(p_shelves -> 'currently-reading') is distinct from 'array'
     or jsonb_typeof(read_books) is distinct from 'array' then
    raise exception 'a day and a list of books for each shelf are required' using errcode = '22023';
  end if;

  first_sync := not exists (
    select 1 from public.books where user_id = owner_id and shelf = 'read'
  );
  if not first_sync and jsonb_array_length(read_books) = 0 then
    raise exception 'the read shelf is empty but finished books are stored' using errcode = '22023';
  end if;

  -- With this many stored, an old book can be new to the list even when it is now shorter.
  may_be_cut_short := jsonb_array_length(read_books) >= widget_limit or (
    select count(*) >= widget_limit from public.books where user_id = owner_id and shelf = 'read'
  );

  select coalesce(array_agg(goodreads_review_id), '{}') into was_reading
  from public.books where user_id = owner_id and shelf = 'currently-reading';

  -- The last place on the list held by a book that already has a Read-through.
  select max(item.place) into last_known
  from jsonb_array_elements(read_books) with ordinality as item (book, place)
  join public.books as known
    on known.user_id = owner_id
   and known.goodreads_review_id = item.book ->> 'goodreads_review_id'
  where exists (select 1 from public.read_throughs where book_id = known.id);

  -- `read` goes second, so it wins for a book that moved between the two requests.
  foreach current_shelf in array array['currently-reading', 'read']
  loop
    insert into public.books as stored_books
      (user_id, goodreads_review_id, goodreads_book_id, shelf, position, title, author,
       cover_url, rating)
    select owner_id, item.book ->> 'goodreads_review_id', item.book ->> 'goodreads_book_id',
           current_shelf, item.place - 1, item.book ->> 'title', item.book ->> 'author',
           item.book ->> 'cover_url', (item.book ->> 'rating')::numeric
    from jsonb_array_elements(p_shelves -> current_shelf) with ordinality as item (book, place)
    on conflict (user_id, goodreads_review_id) do update
      set goodreads_book_id = excluded.goodreads_book_id,
          shelf = excluded.shelf,
          position = excluded.position,
          title = excluded.title,
          author = excluded.author,
          cover_url = excluded.cover_url,
          rating = excluded.rating,
          synced_at = now();
  end loop;

  -- A book new to `read` was finished today if it was being read at the last sync. So was any
  -- other, unless it may have been there all along: at the first sync, or at the end of a
  -- list that may be cut short, where an older book moves up when another leaves. The worker
  -- asks for the most recently finished first.
  insert into public.read_throughs (user_id, book_id, finished_on)
  select owner_id, book.id,
         case
           when book.goodreads_review_id = any (was_reading) then p_day
           when first_sync then null
           when may_be_cut_short and item.place > coalesce(last_known, 0) then null
           else p_day
         end
  from jsonb_array_elements(read_books) with ordinality as item (book, place)
  join public.books as book
    on book.user_id = owner_id
   and book.goodreads_review_id = item.book ->> 'goodreads_review_id'
  where not exists (select 1 from public.read_throughs where book_id = book.id);

  -- What has left `currently-reading`: a book finished before goes back among the finished
  -- ones, and any other is deleted. Nothing is removed for leaving `read` yet (#225).
  select array_agg(book.id) into left_reading
  from public.books as book
  where book.user_id = owner_id
    and book.shelf = 'currently-reading'
    and not exists (
      select 1 from jsonb_array_elements(p_shelves -> 'currently-reading') as item (book)
      where item.book ->> 'goodreads_review_id' = book.goodreads_review_id
    );

  delete from public.books as book
  where book.id = any (left_reading)
    and not exists (select 1 from public.read_throughs where book_id = book.id);

  update public.books set shelf = 'read' where id = any (left_reading);
end
$$;

revoke all on function public.sync_reading_shelves(jsonb, date) from public, anon;
grant execute on function public.sync_reading_shelves(jsonb, date) to authenticated;

-- One row for each Read-through. Like published.currently_reading, it does not leave out
-- Unpublished days, on purpose, and scripts/verify-published-views.sql exempts it by name.
-- The book id is Goodreads' own id for the book, not the owner's copy, so it is safe to
-- publish; the review id is not.
create view published.finished_books
with (security_barrier = true, security_invoker = false)
as
select read_through.finished_on, books.title, books.author, books.cover_url, books.rating,
       books.goodreads_book_id
from public.read_throughs as read_through
join public.books as books on books.id = read_through.book_id
join publishing.published_owner as owner
  on owner.user_id = read_through.user_id and owner.user_id = books.user_id;

comment on view published.finished_books is
  'Public: the books the published owner has finished, and when. Readable by anyone.';

revoke all on published.finished_books from public, anon, authenticated;
grant select on published.finished_books to anon;
