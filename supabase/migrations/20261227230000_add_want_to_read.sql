-- Want to read (#226): the `to-read` shelf, and the published view behind that part of
-- /reading. See docs/integrations/GOODREADS.md.

alter table public.books
  drop constraint books_shelf_known;

alter table public.books
  add constraint books_shelf_known check (shelf in ('currently-reading', 'read', 'to-read'));

-- As in 20261227220000, with the third shelf. The grants on it are unchanged.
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

  -- Believable only if every finished book is being read again, or is wanted again.
  if jsonb_array_length(read_books) = 0 and exists (
    select 1
    from public.read_throughs as read_through
    join public.books as book on book.id = read_through.book_id
    where read_through.user_id = owner_id
      and book.goodreads_review_id <> all (listed_current || listed_wanted)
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

  -- A stored book on no list is deleted, with its Read-throughs, unless it may only have
  -- dropped off the end of a full one: `to-read` for a wanted book, `read` for a finished one.
  delete from public.books as book
  where book.user_id = owner_id
    and book.goodreads_review_id <> all (listed_current || listed_read || listed_wanted)
    and (book.shelf <> 'to-read' or jsonb_array_length(wanted_books) < widget_limit)
    and (
      jsonb_array_length(read_books) < widget_limit
      or not exists (select 1 from public.read_throughs where book_id = book.id)
    );

  -- A finished one kept that way is no longer being read, or wanted.
  update public.books
  set shelf = 'read'
  where user_id = owner_id
    and (shelf = 'currently-reading'
         or (shelf = 'to-read' and jsonb_array_length(wanted_books) < widget_limit))
    and goodreads_review_id <> all (listed_current || listed_wanted);

  -- The wanted ones kept although a full list left them out were added before all those on it,
  -- so they go after them. The ones that dropped off last still have the lowest places.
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

-- Like the other reading views, it does not leave out Unpublished days, on purpose, and
-- scripts/verify-published-views.sql exempts it by name.
create view published.want_to_read
with (security_barrier = true, security_invoker = false)
as
select books.position, books.title, books.author, books.cover_url, books.goodreads_book_id
from public.books as books
join publishing.published_owner as owner on owner.user_id = books.user_id
where books.shelf = 'to-read';

comment on view published.want_to_read is
  'Public: the books the published owner wants to read, newest added first. Readable by anyone.';

revoke all on published.want_to_read from public, anon, authenticated;
grant select on published.want_to_read to anon;
