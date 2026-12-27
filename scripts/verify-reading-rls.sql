\set ON_ERROR_STOP on

-- Verifies public.books and replace_reading_shelf (#222): only the owner can read or change
-- their books, and a shelf is replaced whole or not at all. What is published is checked
-- by scripts/verify-published-views.sql.
-- Run against a Supabase database, local or hosted:
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f scripts/verify-reading-rls.sql
-- For hosted, see docs/ARCHITECTURE.md, Roles and ownership policy.
-- It creates its own two users and rolls everything back, so it leaves nothing behind.

begin;

do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.books'::regclass) then
    raise exception 'books does not have row level security enabled';
  end if;
  if (select array_agg(cmd order by cmd) from pg_policies
        where schemaname = 'public' and tablename = 'books' and permissive = 'PERMISSIVE')
     is distinct from array['DELETE', 'INSERT', 'SELECT', 'UPDATE'] then
    raise exception 'books does not have one ownership policy for each of the four verbs';
  end if;
  if has_table_privilege('anon', 'public.books', 'select, insert, update, delete')
     or has_function_privilege('anon', 'public.replace_reading_shelf(text, jsonb)', 'execute') then
    raise exception 'anon can reach books';
  end if;
  if not has_function_privilege('authenticated', 'public.replace_reading_shelf(text, jsonb)', 'execute')
     or (select prosecdef from pg_proc where oid = 'public.replace_reading_shelf(text, jsonb)'::regprocedure) then
    raise exception 'replace_reading_shelf is not run by authenticated with its own rights';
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

create function pg_temp.shelf() returns text language sql as $$
  select coalesce(string_agg(title, ', ' order by position), 'empty') from public.books
$$;

set local role authenticated;

do $$
declare
  owner_id uuid := current_setting('test.owner_id')::uuid;
  affected integer;
  kept uuid;
  bad jsonb;
begin
  perform pg_temp.sign_in('test.owner_id');
  perform public.replace_reading_shelf('currently-reading',
    jsonb_build_array(pg_temp.book('1', 'one'), pg_temp.book('2', 'two')));
  if pg_temp.shelf() <> 'one, two' then
    raise exception 'the shelf was not stored: %', pg_temp.shelf();
  end if;
  select id into kept from public.books where goodreads_review_id = '2';

  -- A book that left goes, a new one comes, and one that stayed is the same row.
  perform public.replace_reading_shelf('currently-reading',
    jsonb_build_array(pg_temp.book('3', 'three'), pg_temp.book('2', 'two again')));
  if pg_temp.shelf() <> 'three, two again'
     or not exists (select 1 from public.books where id = kept) then
    raise exception 'the shelf was not replaced: %', pg_temp.shelf();
  end if;

  -- A list that cannot be stored in full changes nothing.
  foreach bad in array array[
    null, 'null'::jsonb, '{}'::jsonb,
    jsonb_build_array(pg_temp.book('4', 'four'), pg_temp.book('5', ' ')),
    jsonb_build_array(pg_temp.book('4', 'four'), pg_temp.book('4', 'four')),
    jsonb_build_array(pg_temp.book('4', 'four'), '{}'::jsonb)
  ]
  loop
    begin
      perform public.replace_reading_shelf('currently-reading', bad);
      raise exception using errcode = 'P0002', message = format('accepted a bad list: %s', bad);
    exception
      when no_data_found then raise;
      when others then null;
    end;
    if pg_temp.shelf() <> 'three, two again' then
      raise exception 'a bad list changed the shelf: %', bad;
    end if;
  end loop;

  -- The second user sees and changes nothing of the first user's.
  perform pg_temp.sign_in('test.other_id');
  if pg_temp.shelf() <> 'empty' then
    raise exception 'second user can read the owner''s books';
  end if;
  update public.books set title = 'changed' where user_id = owner_id;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'second user can update the owner''s books';
  end if;
  delete from public.books where user_id = owner_id;
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'second user can delete the owner''s books';
  end if;
  begin
    insert into public.books (user_id, goodreads_review_id, shelf, position, title, author)
    values (owner_id, '9', 'currently-reading', 0, 'forged', 'x');
    raise exception 'second user can insert a book owned by the first user';
  exception
    when insufficient_privilege then null;
  end;
  perform public.replace_reading_shelf('currently-reading',
    jsonb_build_array(pg_temp.book('3', 'mine')));
  perform public.replace_reading_shelf('currently-reading', '[]');
  if pg_temp.shelf() <> 'empty' then
    raise exception 'an empty shelf was not stored as empty';
  end if;

  perform pg_temp.sign_in('test.owner_id');
  if pg_temp.shelf() <> 'three, two again' then
    raise exception 'the second user changed the owner''s shelf: %', pg_temp.shelf();
  end if;

  -- A session with no user cannot write.
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  begin
    perform public.replace_reading_shelf('currently-reading', '[]');
    raise exception 'a session with no user can replace a shelf';
  exception
    when insufficient_privilege then null;
  end;
end
$$;

rollback;

select 'reading RLS verification passed' as result;
