-- Re-reads, undone finishes and removed books (#225). See docs/integrations/GOODREADS.md.

-- True when the sync recorded the Finish date, which is the only kind it may undo. It is
-- false for an unknown date and for one from a Goodreads export.
alter table public.read_throughs
  add column dated_by_sync boolean not null default false;

-- The sync dates a Read-through on the Local day it creates it.
update public.read_throughs
set dated_by_sync = true
where finished_on = (created_at at time zone 'Europe/London')::date;

-- The grants on it are unchanged.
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
  -- How long after a finish going back to `currently-reading` undoes it.
  undo_days constant integer := 7;
  current_shelf text;
  current_books jsonb := p_shelves -> 'currently-reading';
  read_books jsonb := p_shelves -> 'read';
  listed_current text[];
  listed_read text[];
  first_sync boolean;
  may_be_cut_short boolean;
  last_known integer;
  was_reading text[];
  was_read text[];
begin
  if owner_id is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- Without this, a missing list would read as an empty shelf.
  if p_day is null
     or jsonb_typeof(current_books) is distinct from 'array'
     or jsonb_typeof(read_books) is distinct from 'array' then
    raise exception 'a day and a list of books for each shelf are required' using errcode = '22023';
  end if;

  select coalesce(array_agg(item.book ->> 'goodreads_review_id'), '{}') into listed_current
  from jsonb_array_elements(current_books) as item (book);
  select coalesce(array_agg(item.book ->> 'goodreads_review_id'), '{}') into listed_read
  from jsonb_array_elements(read_books) as item (book);

  first_sync := not exists (select 1 from public.read_throughs where user_id = owner_id);

  -- Believable only if every finished book is being read again.
  if jsonb_array_length(read_books) = 0 and exists (
    select 1
    from public.read_throughs as read_through
    join public.books as book on book.id = read_through.book_id
    where read_through.user_id = owner_id
      and book.goodreads_review_id <> all (listed_current)
  ) then
    raise exception 'the read shelf is empty but finished books are stored' using errcode = '22023';
  end if;

  -- With this many stored, an old book can be new to the list even when it is now shorter.
  may_be_cut_short := jsonb_array_length(read_books) >= widget_limit or (
    select count(*) >= widget_limit from public.books where user_id = owner_id and shelf = 'read'
  );

  select coalesce(array_agg(goodreads_review_id) filter (where shelf = 'currently-reading'), '{}'),
         coalesce(array_agg(goodreads_review_id) filter (where shelf = 'read'), '{}')
  into was_reading, was_read
  from public.books where user_id = owner_id;

  -- The last place on the list held by a book that was already on the shelf.
  select max(item.place) into last_known
  from jsonb_array_elements(read_books) with ordinality as item (book, place)
  where item.book ->> 'goodreads_review_id' = any (was_read);

  -- `read` goes second, so it wins for a book on both lists. The worker refuses to send a
  -- run in which a book moved, so this is only a safeguard.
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

  -- A book that has just gone back to `currently-reading` soon after the sync recorded its
  -- latest finish was marked finished by mistake.
  delete from public.read_throughs as read_through
  using public.books as book
  where book.id = read_through.book_id
    and book.user_id = owner_id
    and book.shelf = 'currently-reading'
    and book.goodreads_review_id = any (was_read)
    and read_through.dated_by_sync
    and read_through.finished_on >= p_day - undo_days
    and not exists (
      select 1 from public.read_throughs as later
      where later.book_id = book.id and later.created_at > read_through.created_at
    );

  -- A book that was being read at the last sync was finished today, and so gets a Read-through
  -- even if it has one from before. Any other book new to `read` was finished today too, unless
  -- it may have been there all along: at the first sync, or at the end of a list that may be
  -- cut short, where an older book moves up when another leaves. The worker asks for the most
  -- recently finished first.
  insert into public.read_throughs (user_id, book_id, finished_on, dated_by_sync)
  select owner_id, book.id, finish.day, finish.day is not null
  from jsonb_array_elements(read_books) with ordinality as item (book, place)
  join public.books as book
    on book.user_id = owner_id
   and book.goodreads_review_id = item.book ->> 'goodreads_review_id'
  cross join lateral (
    select case
      when book.goodreads_review_id = any (was_reading) then p_day
      when first_sync then null
      when may_be_cut_short and item.place > coalesce(last_known, 0) then null
      else p_day
    end as day
  ) as finish
  where book.goodreads_review_id = any (was_reading)
     or not exists (select 1 from public.read_throughs where book_id = book.id);

  -- A stored book on neither list is deleted, with its Read-throughs. The exception is a
  -- finished one when `read` is full: it may only have dropped off the end of the list.
  delete from public.books as book
  where book.user_id = owner_id
    and book.goodreads_review_id <> all (listed_current || listed_read)
    and (
      jsonb_array_length(read_books) < widget_limit
      or not exists (select 1 from public.read_throughs where book_id = book.id)
    );

  -- One kept that way is no longer being read.
  update public.books
  set shelf = 'read'
  where user_id = owner_id
    and shelf = 'currently-reading'
    and goodreads_review_id <> all (listed_current);
end
$$;
