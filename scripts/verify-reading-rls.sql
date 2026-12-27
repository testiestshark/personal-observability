\set ON_ERROR_STOP on

-- Verifies public.books, public.read_throughs and sync_reading_shelves (#222, #223, #225,
-- #226, #236): only the owner can read or change their books, the shelves are stored whole or not at
-- all, a Finish date is recorded only when it is known, and re-reads, undone finishes and
-- removals follow the rules in docs/integrations/GOODREADS.md. What is published is checked by
-- scripts/verify-published-views.sql.
-- Run against a Supabase database, local or hosted:
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f scripts/verify-reading-rls.sql
-- For hosted, see docs/ARCHITECTURE.md, Roles and ownership policy.
-- It creates its own two users and rolls everything back, so it leaves nothing behind.

begin;

do $$
declare
  owned text;
begin
  foreach owned in array array['books', 'read_throughs']
  loop
    if not (select relrowsecurity from pg_class where oid = format('public.%I', owned)::regclass) then
      raise exception '% does not have row level security enabled', owned;
    end if;
    if (select array_agg(cmd order by cmd) from pg_policies
          where schemaname = 'public' and tablename = owned and permissive = 'PERMISSIVE')
       is distinct from array['DELETE', 'INSERT', 'SELECT', 'UPDATE'] then
      raise exception '% does not have one ownership policy for each of the four verbs', owned;
    end if;
    if has_table_privilege('anon', format('public.%I', owned), 'select, insert, update, delete') then
      raise exception 'anon can reach %', owned;
    end if;
  end loop;
  if has_function_privilege('anon', 'public.sync_reading_shelves(jsonb, date)', 'execute') then
    raise exception 'anon can run sync_reading_shelves';
  end if;
  if not has_function_privilege('authenticated', 'public.sync_reading_shelves(jsonb, date)', 'execute')
     or (select prosecdef from pg_proc where oid = 'public.sync_reading_shelves(jsonb, date)'::regprocedure) then
    raise exception 'sync_reading_shelves is not run by authenticated with its own rights';
  end if;
end
$$;

select set_config('test.owner_id', gen_random_uuid()::text, true),
       set_config('test.other_id', gen_random_uuid()::text, true);

insert into auth.users (id)
values (current_setting('test.owner_id')::uuid),
       (current_setting('test.other_id')::uuid);

create function pg_temp.sign_in(who text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', current_setting(who), 'role', 'authenticated')::text, true)
$$;

-- A book of a shelf, as the worker sends it.
create function pg_temp.book(review text, title text) returns jsonb language sql as $$
  select jsonb_build_object('goodreads_review_id', review, 'goodreads_book_id', null,
    'title', title, 'author', 'Ada Example', 'cover_url', null)
$$;

-- Runs a sync of the three shelves. Everything here is one transaction, so earlier
-- Read-throughs are first made older, as they would be in real use.
create function pg_temp.sync(
  current_books jsonb, read_books jsonb, day date, wanted_books jsonb default '[]')
returns void language sql as $$
  update public.read_throughs set created_at = created_at - interval '1 hour';
  select public.sync_reading_shelves(
    jsonb_build_object('to-read', wanted_books, 'currently-reading', current_books,
                       'read', read_books), day)
$$;

-- The same sync twice: a book on no shelf is removed only by the second one in a row.
create function pg_temp.sync_twice(
  current_books jsonb, read_books jsonb, day date, wanted_books jsonb default '[]')
returns void language sql as $$
  select pg_temp.sync(current_books, read_books, day, wanted_books);
  select pg_temp.sync(current_books, read_books, day, wanted_books)
$$;

-- Books numbered `first` to `last`, each one's title its number.
create function pg_temp.books(first integer, last integer) returns jsonb language sql as $$
  select coalesce(jsonb_agg(pg_temp.book(n::text, n::text) order by n), '[]')
  from generate_series(first, last) as n
$$;

create function pg_temp.shelf() returns text language sql as $$
  select coalesce(string_agg(title, ', ' order by position), 'empty')
  from public.books where shelf = 'currently-reading'
$$;

create function pg_temp.wanted() returns text language sql as $$
  select coalesce(string_agg(title, ', ' order by position), 'empty')
  from public.books where shelf = 'to-read'
$$;

-- Every Read-through the caller can see, as "title=date".
create function pg_temp.finished() returns text language sql as $$
  select coalesce(string_agg(format('%s=%s', b.title, coalesce(r.finished_on::text, 'unknown')),
                             ', ' order by b.title, r.finished_on), 'none')
  from public.read_throughs r join public.books b on b.id = r.book_id
$$;

-- The Read-throughs with a Finish date, as "title=date".
create function pg_temp.dated() returns text language sql as $$
  select coalesce(string_agg(b.title || '=' || r.finished_on, ', ' order by b.title, r.finished_on), 'none')
  from public.read_throughs r join public.books b on b.id = r.book_id
  where r.finished_on is not null
$$;

create function pg_temp.expect(what text, actual text, expected text) returns void
language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception '%: expected %, found %', what, expected, actual;
  end if;
end
$$;

set local role authenticated;

do $$
declare
  owner_id uuid := current_setting('test.owner_id')::uuid;
  affected integer;
  kept uuid;
  bad jsonb;
  none constant jsonb := '[]';
begin
  perform pg_temp.sign_in('test.owner_id');

  -- The first sync cannot know when a book already on `read` was finished.
  perform pg_temp.sync(
    jsonb_build_array(pg_temp.book('1', 'one'), pg_temp.book('2', 'two')),
    jsonb_build_array(pg_temp.book('10', 'old')), '2026-07-01');
  perform pg_temp.expect('first sync, being read', pg_temp.shelf(), 'one, two');
  perform pg_temp.expect('first sync, finished', pg_temp.finished(), 'old=unknown');
  select id into kept from public.books where goodreads_review_id = '2';

  -- After it, a book new to `read` was finished that day, whether or not it was being read.
  -- One that left `currently-reading` goes, a new one comes, and one that stayed is the
  -- same row. A book on both lists is a finished one.
  perform pg_temp.sync_twice(
    jsonb_build_array(pg_temp.book('3', 'three'), pg_temp.book('2', 'two again'),
                      pg_temp.book('4', 'four')),
    jsonb_build_array(pg_temp.book('4', 'four'), pg_temp.book('10', 'old')), '2026-07-14');
  perform pg_temp.expect('second sync, being read', pg_temp.shelf(), 'three, two again');
  perform pg_temp.expect('second sync, finished', pg_temp.finished(), 'four=2026-07-14, old=unknown');
  if not exists (select 1 from public.books where id = kept)
     or exists (select 1 from public.books where title = 'one') then
    raise exception 'currently-reading was not replaced';
  end if;

  -- A later sync does not move a Finish date, and a finished book keeps its row.
  perform pg_temp.sync(
    jsonb_build_array(pg_temp.book('3', 'three')),
    jsonb_build_array(pg_temp.book('2', 'two again'),
                      pg_temp.book('4', 'four'), pg_temp.book('10', 'old')), '2026-07-15');
  perform pg_temp.expect('third sync, finished', pg_temp.finished(),
    'four=2026-07-14, old=unknown, two again=2026-07-15');
  if not exists (select 1 from public.books where id = kept and shelf = 'read') then
    raise exception 'a finished book is not the same row, on read';
  end if;

  -- A book that leaves `read` for no other shelf is removed, with its Read-throughs.
  perform pg_temp.sync_twice(
    jsonb_build_array(pg_temp.book('3', 'three')),
    jsonb_build_array(pg_temp.book('2', 'two again'), pg_temp.book('10', 'old')), '2026-07-16');
  perform pg_temp.expect('left read', pg_temp.finished(), 'old=unknown, two again=2026-07-15');
  if exists (select 1 from public.books where title = 'four') then
    raise exception 'a book on no shelf was kept';
  end if;

  -- Anything that cannot be stored in full changes nothing, on any shelf.
  foreach bad in array array[
    null, 'null'::jsonb, '{}'::jsonb, '[]'::jsonb,
    '{"to-read": [], "currently-reading": []}'::jsonb,
    jsonb_build_object('to-read', none, 'read', pg_temp.books(10, 10)),
    jsonb_build_object('to-read', none, 'currently-reading', none, 'read', none),
    jsonb_build_object('currently-reading', none, 'read', pg_temp.books(10, 10)),
    jsonb_build_object('to-read', null, 'currently-reading', none, 'read', pg_temp.books(10, 10)),
    jsonb_build_object('to-read', jsonb_build_array(pg_temp.book('5', ' ')),
      'currently-reading', none, 'read', pg_temp.books(10, 10)),
    jsonb_build_object('to-read', none, 'currently-reading', none, 'read', null),
    jsonb_build_object('to-read', none, 'currently-reading', none, 'read',
      jsonb_build_array(pg_temp.book('5', 'five'), pg_temp.book('6', ' '))),
    jsonb_build_object('to-read', none, 'currently-reading', none, 'read',
      jsonb_build_array(pg_temp.book('5', 'five'), pg_temp.book('5', 'five'))),
    jsonb_build_object('to-read', none, 'currently-reading', jsonb_build_array('{}'::jsonb), 'read',
      pg_temp.books(10, 10))
  ]
  loop
    begin
      perform public.sync_reading_shelves(bad, '2026-07-18');
      raise exception using errcode = 'P0002', message = format('accepted bad shelves: %s', bad);
    exception
      when no_data_found then raise;
      when others then null;
    end;
    perform pg_temp.expect('after bad shelves', pg_temp.shelf() || ' / ' || pg_temp.finished(),
      'three / old=unknown, two again=2026-07-15');
  end loop;
  begin
    perform pg_temp.sync(none, pg_temp.books(10, 10), null);
    raise exception using errcode = 'P0002', message = 'accepted a sync with no day';
  exception
    when no_data_found then raise;
    when others then null;
  end;

  -- The second user sees and changes nothing of the first user's.
  perform pg_temp.sign_in('test.other_id');
  perform pg_temp.expect('second user reads', pg_temp.shelf() || ' / ' || pg_temp.finished(),
    'empty / none');
  if exists (select 1 from public.read_throughs) then
    raise exception 'second user can read the owner''s read-throughs';
  end if;
  update public.books set title = 'changed' where user_id = owner_id;
  get diagnostics affected = row_count;
  perform pg_temp.expect('books the second user updates', affected::text, '0');
  delete from public.books where user_id = owner_id;
  get diagnostics affected = row_count;
  perform pg_temp.expect('books the second user deletes', affected::text, '0');
  update public.read_throughs set finished_on = null where user_id = owner_id;
  get diagnostics affected = row_count;
  perform pg_temp.expect('read-throughs the second user updates', affected::text, '0');
  delete from public.read_throughs where user_id = owner_id;
  get diagnostics affected = row_count;
  perform pg_temp.expect('read-throughs the second user deletes', affected::text, '0');
  begin
    insert into public.books (user_id, goodreads_review_id, shelf, position, title, author)
    values (owner_id, '9', 'currently-reading', 0, 'forged', 'x');
    raise exception 'second user can insert a book owned by the first user';
  exception
    when insufficient_privilege then null;
  end;
  begin
    insert into public.read_throughs (user_id, book_id) values (owner_id, kept);
    raise exception 'second user can insert a read-through owned by the first user';
  exception
    when insufficient_privilege then null;
  end;
  begin
    insert into public.read_throughs (book_id) values (kept);
    raise exception 'second user can attach a read-through to the first user''s book';
  exception
    when insufficient_privilege then null;
  end;

  -- The second user's own first sync. With nothing finished stored, an empty `read` is valid.
  perform pg_temp.sync(jsonb_build_array(pg_temp.book('3', 'mine')), none, '2026-07-01');
  perform pg_temp.sync_twice(none, none, '2026-07-01');
  perform pg_temp.expect('empty shelves', pg_temp.shelf() || ' / ' || pg_temp.finished(),
    'empty / none');

  -- The first book finished ever, when it was seen being read.
  perform pg_temp.sync(jsonb_build_array(pg_temp.book('3', 'mine')), none, '2026-07-01');
  perform pg_temp.sync(none, jsonb_build_array(pg_temp.book('3', 'mine')), '2026-07-02');
  perform pg_temp.expect('first finish', pg_temp.finished(), 'mine=2026-07-02');
  delete from public.books;

  -- Read twice: going back to `currently-reading` 8 days after the finish keeps it, and the
  -- next finish is a second Read-through. Syncs in between change nothing.
  perform pg_temp.sync(none, pg_temp.books(1, 1), '2026-07-01');
  perform pg_temp.sync(none, pg_temp.books(1, 2), '2026-07-02');
  perform pg_temp.sync(pg_temp.books(2, 2), pg_temp.books(1, 1), '2026-07-10');
  perform pg_temp.expect('8 days after', pg_temp.shelf() || ' / ' || pg_temp.finished(),
    '2 / 1=unknown, 2=2026-07-02');
  perform pg_temp.sync(pg_temp.books(2, 2), pg_temp.books(1, 1), '2026-07-11');
  perform pg_temp.sync(none, pg_temp.books(1, 2), '2026-07-20');
  perform pg_temp.sync(none, pg_temp.books(1, 2), '2026-07-21');
  perform pg_temp.expect('finished twice', pg_temp.shelf() || ' / ' || pg_temp.finished(),
    'empty / 1=unknown, 2=2026-07-02, 2=2026-07-20');

  -- Going back 7 days after the finish undoes that finish only, once, and the book can then
  -- be finished again.
  perform pg_temp.sync(pg_temp.books(2, 2), pg_temp.books(1, 1), '2026-07-27');
  perform pg_temp.sync(pg_temp.books(2, 2), pg_temp.books(1, 1), '2026-07-27');
  perform pg_temp.expect('7 days after', pg_temp.shelf() || ' / ' || pg_temp.finished(),
    '2 / 1=unknown, 2=2026-07-02');
  perform pg_temp.sync(none, pg_temp.books(1, 2), '2026-07-28');
  perform pg_temp.expect('finished after an undo', pg_temp.finished(),
    '1=unknown, 2=2026-07-02, 2=2026-07-28');

  -- A finish with no date is never undone, and nor is one the export dated.
  update public.read_throughs set finished_on = '2026-07-27', dated_by_sync = false
  where finished_on = '2026-07-28';
  perform pg_temp.sync(pg_temp.books(1, 2), pg_temp.books(3, 3), '2026-07-29');
  perform pg_temp.expect('neither is undone', pg_temp.shelf() || ' / ' || pg_temp.finished(),
    '1, 2 / 1=unknown, 2=2026-07-02, 2=2026-07-27, 3=2026-07-29');

  -- A finished book that is read again and then taken off every shelf is removed too.
  perform pg_temp.sync_twice(pg_temp.books(1, 1), pg_temp.books(3, 3), '2026-07-30');
  perform pg_temp.expect('stopped reading again', pg_temp.shelf() || ' / ' || pg_temp.finished(),
    '1 / 1=unknown, 3=2026-07-29');

  -- When every finished book is being read again, `read` really is empty. It is not when one
  -- of them is on neither shelf.
  begin
    perform pg_temp.sync(pg_temp.books(1, 1), none, '2026-07-30');
    raise exception using errcode = 'P0002', message = 'accepted an empty read shelf';
  exception
    when no_data_found then raise;
    when others then null;
  end;
  perform pg_temp.sync(pg_temp.books(1, 1) || pg_temp.books(3, 3), none, '2026-07-30');
  perform pg_temp.expect('every finished book being read', pg_temp.shelf() || ' / ' || pg_temp.finished(),
    '1, 3 / 1=unknown');
  delete from public.books;

  -- A full shelf of 100. A finished book that drops off its end stays, and so does one read
  -- again and then on neither list. A book new to the list is dated only ahead of one already
  -- known: at the end, it may be an old book that moved up into the space.
  perform pg_temp.sync(none, pg_temp.books(101, 200), '2026-07-01');
  perform pg_temp.sync(none, pg_temp.books(100, 199), '2026-07-02');
  perform pg_temp.sync(pg_temp.books(101, 101), pg_temp.books(102, 201), '2026-07-03');
  perform pg_temp.sync_twice(none, pg_temp.books(102, 201), '2026-07-03');
  perform pg_temp.expect('books after a full shelf',
    (select count(*) || ' ' || count(*) filter (where shelf = 'read') from public.books), '102 102');
  perform pg_temp.expect('dates after a full shelf', pg_temp.dated(), '100=2026-07-02');
  -- At 99, the list is the whole shelf, so 100 to 103 have left it. 202 may still be an old
  -- book that was never sent.
  perform pg_temp.sync_twice(none, pg_temp.books(104, 202), '2026-07-04');
  perform pg_temp.expect('books once a full shelf has shrunk',
    (select count(*) || ' from ' || min(title) from public.books), '99 from 104');
  perform pg_temp.expect('dates once a full shelf has shrunk', pg_temp.dated(), 'none');
  -- A book that was being read is dated wherever it lands, and its place dates no other: 202
  -- may be an old book.
  delete from public.books;
  perform pg_temp.sync(none, pg_temp.books(101, 200), '2026-07-01');
  perform pg_temp.sync(pg_temp.books(101, 101), pg_temp.books(102, 201), '2026-07-02');
  perform pg_temp.sync(none, pg_temp.books(103, 202) || pg_temp.books(101, 101), '2026-07-03');
  perform pg_temp.expect('a book read again, at the end of the list', pg_temp.dated(),
    '101=2026-07-03');
  delete from public.books;

  -- Want to read, in the order sent. A book with no cover or book id, as all of these, is
  -- stored. One that leaves the shelf goes.
  perform pg_temp.sync(none, none, '2026-08-01', pg_temp.books(1, 5));
  perform pg_temp.expect('want to read', pg_temp.wanted(), '1, 2, 3, 4, 5');
  -- Book 1 is started and book 2 finished, each still on the list read a moment before.
  -- Book 2 is dated although this is the first sync with anything on `read`. 5 is taken off.
  perform pg_temp.sync_twice(pg_temp.books(1, 1), pg_temp.books(2, 2) || pg_temp.books(9, 9),
    '2026-08-02', pg_temp.books(1, 4));
  perform pg_temp.expect('want to read, then started or finished',
    pg_temp.wanted() || ' / ' || pg_temp.shelf() || ' / ' || pg_temp.finished(),
    '3, 4 / 1 / 2=2026-08-02, 9=unknown');
  perform pg_temp.expect('books after one was taken off',
    (select count(*) from public.books)::text, '5');
  -- A finished book wanted again keeps its Read-through, there and once taken off again. One
  -- put back unfinished is only wanted.
  perform pg_temp.sync_twice(none, pg_temp.books(9, 9), '2026-08-03',
    pg_temp.books(1, 2) || pg_temp.books(4, 4));
  perform pg_temp.expect('wanted again',
    pg_temp.wanted() || ' / ' || pg_temp.shelf() || ' / ' || pg_temp.finished(),
    '1, 2, 4 / empty / 2=2026-08-02, 9=unknown');
  -- Put back on `read` from there, it may not have been read again, so it gets no second one.
  perform pg_temp.sync_twice(none, pg_temp.books(2, 2) || pg_temp.books(9, 9), '2026-08-04',
    pg_temp.books(1, 1));
  perform pg_temp.expect('wanted again, then put back', pg_temp.wanted() || ' / ' || pg_temp.finished(),
    '1 / 2=2026-08-02, 9=unknown');
  -- When every finished book is wanted again, `read` really is empty.
  perform pg_temp.sync_twice(none, none, '2026-08-05', pg_temp.books(2, 2) || pg_temp.books(9, 9));
  perform pg_temp.expect('every finished book wanted', pg_temp.wanted() || ' / ' || pg_temp.finished(),
    '2, 9 / 2=2026-08-02, 9=unknown');
  -- An empty shelf is valid. A finished book taken off it, and on no other, is removed.
  perform pg_temp.sync_twice(none, pg_temp.books(9, 9), '2026-08-05');
  perform pg_temp.expect('nothing wanted', pg_temp.wanted() || ' / ' || pg_temp.finished(),
    'empty / 9=unknown');
  perform pg_temp.expect('books when nothing is wanted',
    (select count(*) from public.books)::text, '1');

  -- A full shelf of 100: a book missing from the list may only have dropped off its end, so it
  -- is kept, after those on the list and in the order they dropped off.
  perform pg_temp.sync(none, pg_temp.books(9, 9), '2026-08-05', pg_temp.books(103, 202));
  perform pg_temp.sync(none, pg_temp.books(9, 9), '2026-08-06', pg_temp.books(102, 201));
  perform pg_temp.sync(none, pg_temp.books(9, 9), '2026-08-07', pg_temp.books(100, 199));
  perform pg_temp.expect('want to read past a full shelf', pg_temp.wanted(),
    (select string_agg(n::text, ', ' order by n) from generate_series(100, 202) as n));
  -- One of the kept ones is still removed from the list by being started.
  perform pg_temp.sync(pg_temp.books(201, 201), pg_temp.books(9, 9), '2026-08-08',
    pg_temp.books(100, 199));
  perform pg_temp.expect('a kept book started', pg_temp.wanted(),
    (select string_agg(n::text, ', ' order by n) from generate_series(100, 202) as n where n <> 201));
  -- Under 100 the list is the whole shelf again.
  perform pg_temp.sync_twice(none, pg_temp.books(9, 9), '2026-08-09', pg_temp.books(100, 198));
  perform pg_temp.expect('want to read under a full shelf', pg_temp.wanted(),
    (select string_agg(n::text, ', ' order by n) from generate_series(100, 198) as n));
  delete from public.books;

  -- Each shelf's limit is its own. A finished book taken off `to-read` may be past the end of a
  -- full `read`, so it goes back among the finished ones; an unfinished one goes.
  perform pg_temp.sync(none, pg_temp.books(101, 200), '2026-08-10');
  perform pg_temp.sync(none, pg_temp.books(102, 201), '2026-08-11',
    pg_temp.books(101, 101) || pg_temp.books(300, 300));
  perform pg_temp.expect('a finished book wanted', pg_temp.wanted(), '101, 300');
  perform pg_temp.sync_twice(none, pg_temp.books(102, 201), '2026-08-12');
  perform pg_temp.expect('off to-read with a full read shelf',
    (select count(*) || ' ' || count(*) filter (where shelf = 'read') from public.books), '101 101');
  delete from public.books;

  -- One missed sync removes nothing and moves nothing, whichever shelf the book was on.
  perform pg_temp.sync(none, pg_temp.books(1, 2), '2026-09-01');
  perform pg_temp.sync(pg_temp.books(3, 3), pg_temp.books(1, 2), '2026-09-01', pg_temp.books(4, 4));
  perform pg_temp.sync(none, pg_temp.books(1, 1), '2026-09-02');
  perform pg_temp.expect('missed once',
    pg_temp.wanted() || ' / ' || pg_temp.shelf() || ' / ' || pg_temp.finished(),
    '4 / 3 / 1=unknown, 2=unknown');
  -- Seen in between, a book can be missed again. The other two are now missed twice.
  perform pg_temp.sync(none, pg_temp.books(1, 2), '2026-09-02');
  perform pg_temp.sync(none, pg_temp.books(1, 1), '2026-09-02');
  perform pg_temp.expect('missed twice, but not in a row',
    pg_temp.wanted() || ' / ' || pg_temp.shelf() || ' / ' || pg_temp.finished(),
    'empty / empty / 1=unknown, 2=unknown');
  -- `read` can be empty when the only finished book not listed elsewhere was already missed.
  perform pg_temp.sync(pg_temp.books(1, 1), none, '2026-09-02');
  perform pg_temp.expect('missed twice, with an empty read shelf',
    pg_temp.shelf() || ' / ' || pg_temp.finished(), '1 / 1=unknown');
  delete from public.books;

  -- A book that moves shelf with a missed sync in between ends up as if it had moved at once:
  -- finished, a finish undone, finished a second time, and finished straight from `to-read`.
  perform pg_temp.sync(pg_temp.books(2, 2), pg_temp.books(1, 1), '2026-09-01', pg_temp.books(3, 3));
  perform pg_temp.sync(none, pg_temp.books(1, 1), '2026-09-02');
  perform pg_temp.sync(none, pg_temp.books(1, 3), '2026-09-02');
  perform pg_temp.expect('finished after a missed sync', pg_temp.finished(),
    '1=unknown, 2=2026-09-02, 3=2026-09-02');
  perform pg_temp.sync(none, pg_temp.books(1, 1) || pg_temp.books(3, 3), '2026-09-03');
  perform pg_temp.sync(pg_temp.books(2, 2), pg_temp.books(1, 1) || pg_temp.books(3, 3), '2026-09-03');
  perform pg_temp.expect('undone after a missed sync', pg_temp.shelf() || ' / ' || pg_temp.finished(),
    '2 / 1=unknown, 3=2026-09-02');
  perform pg_temp.sync(pg_temp.books(3, 3), pg_temp.books(1, 2), '2026-09-20');
  perform pg_temp.sync(none, pg_temp.books(1, 2), '2026-09-21');
  perform pg_temp.sync(none, pg_temp.books(1, 3), '2026-09-21');
  perform pg_temp.expect('finished twice after a missed sync', pg_temp.finished(),
    '1=unknown, 2=2026-09-20, 3=2026-09-02, 3=2026-09-21');
  delete from public.books;

  -- The same with a full `read` shelf, where a finished book is never deleted.
  perform pg_temp.sync(none, pg_temp.books(101, 200), '2026-09-01');
  perform pg_temp.sync(pg_temp.books(101, 101), pg_temp.books(102, 201), '2026-09-02');
  perform pg_temp.sync(none, pg_temp.books(102, 201), '2026-09-03');
  perform pg_temp.sync(none, pg_temp.books(101, 200), '2026-09-03');
  perform pg_temp.expect('finished after a missed sync, with a full shelf', pg_temp.dated(),
    '101=2026-09-03');
  -- Being past the end of a full list is not being missed: 201 has been for two syncs, and
  -- goes only at the second one that sends the whole shelf without it.
  perform pg_temp.sync(none, pg_temp.books(101, 200), '2026-09-04');
  perform pg_temp.sync(none, pg_temp.books(101, 199), '2026-09-04');
  perform pg_temp.expect('past the end, then missed once',
    (select count(*) || ' to ' || max(title) from public.books), '101 to 201');
  perform pg_temp.sync(none, pg_temp.books(101, 199), '2026-09-04');
  perform pg_temp.expect('past the end, then missed twice',
    (select count(*) || ' to ' || max(title) from public.books), '99 to 199');
  delete from public.books;
  -- One that a whole list has missed is still removed when the next list is full again.
  perform pg_temp.sync(none, pg_temp.books(101, 200), '2026-09-05', pg_temp.books(301, 400));
  perform pg_temp.sync(none, pg_temp.books(102, 200), '2026-09-05', pg_temp.books(302, 400));
  perform pg_temp.sync(none, pg_temp.books(102, 201), '2026-09-05', pg_temp.books(302, 401));
  perform pg_temp.expect('missed twice, the second time by a full list',
    (select count(*) || ' from ' || min(title) || ', ' || count(*) filter (where title = '301')
     from public.books), '200 from 102, 0');
  delete from public.books;

  perform pg_temp.sign_in('test.owner_id');
  perform pg_temp.expect('owner after the second user', pg_temp.shelf() || ' / ' || pg_temp.finished(),
    'three / old=unknown, two again=2026-07-15');

  -- A session with no user cannot write.
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  begin
    perform pg_temp.sync(none, none, '2026-07-18');
    raise exception 'a session with no user can sync the shelves';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

rollback;

select 'reading RLS verification passed' as result;
