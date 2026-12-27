\set ON_ERROR_STOP on

-- Verifies public.books, public.read_throughs and sync_reading_shelves (#222, #223, #226): only the
-- owner can read or change their books, the shelves are stored whole or not at all, and a
-- Finish date is recorded only when it is known. What is published is checked by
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

-- Runs a sync of the three shelves.
create function pg_temp.sync(
  current_books jsonb, read_books jsonb, day date, wanted_books jsonb default '[]')
returns void language sql as $$
  select public.sync_reading_shelves(
    jsonb_build_object('to-read', wanted_books, 'currently-reading', current_books,
                       'read', read_books), day)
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
  perform pg_temp.sync(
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

  -- A finished book being read again keeps its Read-through, and so does one then taken off
  -- `currently-reading`, which stops being shown as being read.
  perform pg_temp.sync(
    jsonb_build_array(pg_temp.book('3', 'three'), pg_temp.book('4', 'four')),
    jsonb_build_array(pg_temp.book('10', 'old')), '2026-07-16');
  perform pg_temp.expect('reading again', pg_temp.shelf(), 'three, four');
  perform pg_temp.sync(
    jsonb_build_array(pg_temp.book('3', 'three')),
    jsonb_build_array(pg_temp.book('10', 'old')), '2026-07-17');
  perform pg_temp.expect('stopped reading again', pg_temp.shelf(), 'three');
  perform pg_temp.expect('finished after reading again', pg_temp.finished(),
    'four=2026-07-14, old=unknown, two again=2026-07-15');

  -- Anything that cannot be stored in full changes nothing, on either shelf.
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
      'three / four=2026-07-14, old=unknown, two again=2026-07-15');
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
  perform pg_temp.sync(none, none, '2026-07-01');
  perform pg_temp.expect('empty shelves', pg_temp.shelf() || ' / ' || pg_temp.finished(),
    'empty / none');

  -- The first book finished ever, when it was seen being read.
  perform pg_temp.sync(jsonb_build_array(pg_temp.book('3', 'mine')), none, '2026-07-01');
  perform pg_temp.sync(none, jsonb_build_array(pg_temp.book('3', 'mine')), '2026-07-02');
  perform pg_temp.expect('first finish', pg_temp.finished(), 'mine=2026-07-02');
  delete from public.books;

  -- A full shelf of 100. A finished book that drops off its end stays. A book new to the
  -- list is dated only ahead of one already known: at the end, it may be an old book that
  -- moved up into the space.
  perform pg_temp.sync(none, pg_temp.books(101, 200), '2026-07-01');
  perform pg_temp.sync(none, pg_temp.books(100, 199), '2026-07-02');
  perform pg_temp.sync(none, pg_temp.books(102, 201), '2026-07-03');
  perform pg_temp.expect('books after a full shelf', (select count(*) from public.books)::text, '102');
  perform pg_temp.expect('dates after a full shelf',
    (select string_agg(b.title || '=' || r.finished_on, ', ')
       from public.read_throughs r join public.books b on b.id = r.book_id
       where r.finished_on is not null),
    '100=2026-07-02');
  -- Nor when the list then falls below 100: 202 may be an old book that was never sent.
  perform pg_temp.sync(none, pg_temp.books(104, 202), '2026-07-04');
  perform pg_temp.expect('dates once a full shelf has shrunk',
    (select string_agg(b.title || '=' || r.finished_on, ', ')
       from public.read_throughs r join public.books b on b.id = r.book_id
       where r.finished_on is not null),
    '100=2026-07-02');
  -- A book that was being read is dated wherever it lands.
  perform pg_temp.sync(pg_temp.books(300, 300), pg_temp.books(104, 202), '2026-07-05');
  perform pg_temp.sync(none, pg_temp.books(104, 202) || pg_temp.books(300, 300), '2026-07-06');
  perform pg_temp.expect('a book that was being read, at the end of the list',
    (select r.finished_on::text from public.read_throughs r join public.books b on b.id = r.book_id
       where b.title = '300'),
    '2026-07-06');
  delete from public.books;

  -- Want to read, in the order sent. A book with no cover or book id, as all of these, is
  -- stored. One that leaves the shelf goes.
  perform pg_temp.sync(none, none, '2026-08-01', pg_temp.books(1, 5));
  perform pg_temp.expect('want to read', pg_temp.wanted(), '1, 2, 3, 4, 5');
  -- Book 1 is started and book 2 finished, each still on the list read a moment before.
  -- Book 2 is dated although this is the first sync with anything on `read`. 5 is taken off.
  perform pg_temp.sync(pg_temp.books(1, 1), pg_temp.books(2, 2) || pg_temp.books(9, 9),
    '2026-08-02', pg_temp.books(1, 4));
  perform pg_temp.expect('want to read, then started or finished',
    pg_temp.wanted() || ' / ' || pg_temp.shelf() || ' / ' || pg_temp.finished(),
    '3, 4 / 1 / 2=2026-08-02, 9=unknown');
  perform pg_temp.expect('books after one was taken off',
    (select count(*) from public.books)::text, '5');
  -- A finished book wanted again keeps its Read-through, there and once taken off again. One
  -- put back unfinished is only wanted.
  perform pg_temp.sync(none, pg_temp.books(9, 9), '2026-08-03',
    pg_temp.books(1, 2) || pg_temp.books(4, 4));
  perform pg_temp.expect('wanted again',
    pg_temp.wanted() || ' / ' || pg_temp.shelf() || ' / ' || pg_temp.finished(),
    '1, 2, 4 / empty / 2=2026-08-02, 9=unknown');
  -- An empty shelf is valid.
  perform pg_temp.sync(none, pg_temp.books(9, 9), '2026-08-04');
  perform pg_temp.expect('nothing wanted', pg_temp.wanted() || ' / ' || pg_temp.finished(),
    'empty / 2=2026-08-02, 9=unknown');
  perform pg_temp.expect('books when nothing is wanted',
    (select count(*) from public.books)::text, '2');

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
  perform pg_temp.sync(none, pg_temp.books(9, 9), '2026-08-09', pg_temp.books(100, 198));
  perform pg_temp.expect('want to read under a full shelf', pg_temp.wanted(),
    (select string_agg(n::text, ', ' order by n) from generate_series(100, 198) as n));

  perform pg_temp.sign_in('test.owner_id');
  perform pg_temp.expect('owner after the second user', pg_temp.shelf() || ' / ' || pg_temp.finished(),
    'three / four=2026-07-14, old=unknown, two again=2026-07-15');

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
