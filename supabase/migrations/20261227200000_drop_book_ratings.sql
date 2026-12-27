-- The owner decided not to keep their Goodreads ratings anywhere (#165, docs/NON_GOALS.md).
-- This deletes the stored ones and takes the column out of the published view.

drop view published.finished_books;

alter table public.books drop column rating;

-- As in 20261227180000, without the rating. The grants on it are unchanged.
create or replace function public.sync_reading_shelves(p_shelves jsonb, p_day date)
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
       cover_url)
    select owner_id, item.book ->> 'goodreads_review_id', item.book ->> 'goodreads_book_id',
           current_shelf, item.place - 1, item.book ->> 'title', item.book ->> 'author',
           item.book ->> 'cover_url'
    from jsonb_array_elements(p_shelves -> current_shelf) with ordinality as item (book, place)
    on conflict (user_id, goodreads_review_id) do update
      set goodreads_book_id = excluded.goodreads_book_id,
          shelf = excluded.shelf,
          position = excluded.position,
          title = excluded.title,
          author = excluded.author,
          cover_url = excluded.cover_url,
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

-- As in 20261227180000, without the rating.
create view published.finished_books
with (security_barrier = true, security_invoker = false)
as
select read_through.finished_on, books.title, books.author, books.cover_url,
       books.goodreads_book_id
from public.read_throughs as read_through
join public.books as books on books.id = read_through.book_id
join publishing.published_owner as owner
  on owner.user_id = read_through.user_id and owner.user_id = books.user_id;

comment on view published.finished_books is
  'Public: the books the published owner has finished, and when. Readable by anyone.';

revoke all on published.finished_books from public, anon, authenticated;
grant select on published.finished_books to anon;
