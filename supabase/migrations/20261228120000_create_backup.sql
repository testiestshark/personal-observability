-- The weekly backup (#255, ADR 0004): a function that returns the Irreplaceable data
-- (CONTEXT.md) already encrypted, for a worker that must not be able to read it. See
-- docs/BACKUP.md.

create extension if not exists pgcrypto with schema extensions;

-- Whoever can replace the key can read the next backup. Like `ingestion`, the schema is not
-- exposed to the API and no API role can use it: only the function below reads it, and only
-- the owner sets it, with SQL.
create schema backup;
revoke all on schema backup from public, anon, authenticated, service_role;

create table backup.public_key (
  -- Always true, so the primary key allows one key at most.
  singleton boolean primary key default true,
  -- An OpenPGP public key, not armored.
  key bytea not null,
  created_at timestamptz not null default now(),

  constraint public_key_one_row check (singleton)
);

alter table backup.public_key enable row level security;
revoke all on backup.public_key from public, anon, authenticated, service_role;

-- Answers {"backup": <an armored OpenPGP message>, "rows": {<table>: <count>, ...}}. Decrypted,
-- the message is {"format": 1, "created_at": ..., "tables": {<table>: [<row>, ...], ...}}.
--
-- Security definer, because it reads past the second factor rule on weight entries and
-- unpublished days (#213): the worker that calls it has nobody there to enter a code. So it
-- must return nothing readable but the counts, and only ever the caller's own rows.
create function public.create_backup()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  encryption_key bytea;
  tables jsonb;
begin
  if owner_id is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select key into encryption_key from backup.public_key;
  if encryption_key is null then
    raise exception 'no backup key is set' using errcode = '55000';
  end if;

  -- One statement, so that every table is read as it stood at the same moment. Whole rows, so
  -- that a column added later is in the backup too.
  select jsonb_build_object(
    'weight_entries', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.recorded_at, t.id), '[]')
      from public.weight_entries as t where t.user_id = owner_id
    ),
    'unpublished_days', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.day), '[]')
      from public.unpublished_days as t where t.user_id = owner_id
    ),
    'daily_nutrition', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.day), '[]')
      from public.daily_nutrition as t where t.user_id = owner_id
    ),
    'books', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at, t.id), '[]')
      from public.books as t where t.user_id = owner_id
    ),
    'read_throughs', (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at, t.id), '[]')
      from public.read_throughs as t where t.user_id = owner_id
    )
  ) into tables;

  return jsonb_build_object(
    'backup', extensions.armor(extensions.pgp_pub_encrypt_bytea(
      convert_to(
        jsonb_build_object('format', 1, 'created_at', now(), 'tables', tables)::text, 'UTF8'
      ),
      encryption_key,
      -- Not compressed, because the length would then say something about the contents.
      'cipher-algo=aes256, compress-algo=0'
    )),
    'rows', (
      select jsonb_object_agg(t.name, jsonb_array_length(t.contents))
      from jsonb_each(tables) as t (name, contents)
    )
  );
end
$$;

revoke all on function public.create_backup() from public, anon, authenticated, service_role;
grant execute on function public.create_backup() to authenticated;
