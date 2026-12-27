-- A book on no shelf is removed only at the second sync in a row that misses it (#236), in case
-- Goodreads takes a book off one shelf before showing it on another. See
-- docs/integrations/GOODREADS.md.

alter table public.books
  add column missing_at_last_sync boolean not null default false;

comment on column public.books.missing_at_last_sync is
  'The last sync found the book on no shelf. If the next one does too, it is removed from the shelf it was on.';

-- As in 20261227230000, except for the books on no shelf. The grants on it are unchanged.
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
  wanted_books jsonb := p_shelves -> 'to-read';
  listed_current text[];
  listed_read text[];
  listed_wanted text[];
  first_sync boolean;
  may_be_cut_short boolean;
  last_known integer;
  was_reading text[];
  was_read text[];
  was_wanted text[];
  missing text[];
begin
  if owner_id is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- Without this, a missing list would read as an empty shelf.
  if p_day is null
     or jsonb_typeof(current_books) is distinct from 'array'
     or jsonb_typeof(read_books) is distinct from 'array'
     or jsonb_typeof(wanted_books) is distinct from 'array' then
    raise exception 'a day and a list of books for each shelf are required' using errcode = '22023';
  end if;

  select coalesce(array_agg(item.book ->> 'goodreads_review_id'), '{}') into listed_current
  from jsonb_array_elements(current_books) as item (book);
  select coalesce(array_agg(item.book ->> 'goodreads_review_id'), '{}') into listed_read
  from jsonb_array_elements(read_books) as item (book);
  select coalesce(array_agg(item.book ->> 'goodreads_review_id'), '{}') into listed_wanted
  from jsonb_array_elements(wanted_books) as item (book);

  first_sync := not exists (select 1 from public.read_throughs where user_id = owner_id);

  -- Believable only if every finished book is being read again, is wanted again, or was already
  -- missing at the last sync.
  if jsonb_array_length(read_books) = 0 and exists (
    select 1
    from public.read_throughs as read_through
    join public.books as book on book.id = read_through.book_id
    where read_through.user_id = owner_id
      and book.goodreads_review_id <> all (listed_current || listed_wanted)
      and not book.missing_at_last_sync
  ) then
    raise exception 'the read shelf is empty but finished books are stored' using errcode = '22023';
  end if;

  -- With this many stored, an old book can be new to the list even when it is now shorter.
  may_be_cut_short := jsonb_array_length(read_books) >= widget_limit or (
    select count(*) >= widget_limit from public.books where user_id = owner_id and shelf = 'read'
  );

  select coalesce(array_agg(goodreads_review_id) filter (where shelf = 'currently-reading'), '{}'),
         coalesce(array_agg(goodreads_review_id) filter (where shelf = 'read'), '{}'),
         coalesce(array_agg(goodreads_review_id) filter (where shelf = 'to-read'), '{}')
  into was_reading, was_read, was_wanted
  from public.books where user_id = owner_id;

  -- The last place on the list held by a book that was already on the shelf.
  select max(item.place) into last_known
  from jsonb_array_elements(read_books) with ordinality as item (book, place)
  where item.book ->> 'goodreads_review_id' = any (was_read);

  -- The furthest along goes last, so it wins for a book on two lists. The worker refuses to send a
  -- run in which a book moved, so this is only a safeguard.
  foreach current_shelf in array array['to-read', 'currently-reading', 'read']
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
          missing_at_last_sync = false,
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

  -- A book that was being read when last seen was finished today, and so gets a Read-through
  -- even if it has one from before. Any other book on `read` gets one only if it has none. It
  -- was finished today too, unless it may have been there all along: at the first sync, or at
  -- the end of a list that may be cut short, where an older book moves up when another leaves.
  -- One stored on `to-read` was not there. The worker asks for the most recently finished first.
  insert into public.read_throughs (user_id, book_id, finished_on, dated_by_sync)
  select owner_id, book.id, finish.day, finish.day is not null
  from jsonb_array_elements(read_books) with ordinality as item (book, place)
  join public.books as book
    on book.user_id = owner_id
   and book.goodreads_review_id = item.book ->> 'goodreads_review_id'
  cross join lateral (
    select case
      when book.goodreads_review_id = any (was_reading || was_wanted) then p_day
      when first_sync then null
      when may_be_cut_short and item.place > coalesce(last_known, 0) then null
      else p_day
    end as day
  ) as finish
  where book.goodreads_review_id = any (was_reading)
     or not exists (select 1 from public.read_throughs where book_id = book.id);

  -- A stored book on no list is missing, unless it may only have dropped off the end of its
  -- shelf's full one. The first sync that misses it leaves it as it is, because Goodreads may be
  -- moving it to another shelf: the next sync then sees where from. The second in a row acts,
  -- even if the list is full by then.
  missing := array(
    select book.goodreads_review_id
    from public.books as book
    where book.user_id = owner_id
      and book.goodreads_review_id <> all (listed_current || listed_read || listed_wanted)
      and (
        book.missing_at_last_sync
        or case book.shelf
          when 'to-read' then jsonb_array_length(wanted_books) < widget_limit
          when 'read' then jsonb_array_length(read_books) < widget_limit
          else true
        end
      )
  );

  -- It is deleted, with its Read-throughs, unless it is a finished one that left another shelf
  -- and may be past the end of a full `read`. That one is only no longer being read, or wanted.
  delete from public.books as book
  where book.user_id = owner_id
    and book.goodreads_review_id = any (missing)
    and book.missing_at_last_sync
    and (
      book.shelf = 'read'
      or jsonb_array_length(read_books) < widget_limit
      or not exists (select 1 from public.read_throughs where book_id = book.id)
    );

  -- Those left are missed for the first time, or are such a finished one.
  update public.books
  set shelf = case when missing_at_last_sync then 'read' else shelf end,
      missing_at_last_sync = not missing_at_last_sync
  where user_id = owner_id
    and goodreads_review_id = any (missing);

  -- The wanted ones kept although the list left them out go after those on it: past the
  -- end of a full list, they were added earlier. The ones that dropped off last still have the
  -- lowest places.
  with kept as (
    select id, row_number() over (order by position, id) as place
    from public.books
    where user_id = owner_id
      and shelf = 'to-read'
      and goodreads_review_id <> all (listed_wanted)
  )
  update public.books as book
  set position = jsonb_array_length(wanted_books) + kept.place - 1
  from kept
  where book.id = kept.id;
end
$$;
