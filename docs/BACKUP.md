# The weekly backup

**Status: built (#255), not live. Going live is #258, and restoring with one command is #256.**

Once a week the [checker](integrations/CHECKER.md) stores an encrypted copy of the **Irreplaceable
data** ([CONTEXT.md](../CONTEXT.md)): weigh-ins, **Unpublished days**, nutrition from the phone,
**Books** and **Read-throughs**. Everything else can be synced again from its source. Why it works this
way, and what must stay true, is in
[ADR 0004](adr/0004-backup-is-encrypted-by-the-database.md).

```text
private tables -> create_backup() encrypts to the public key -> checker -> a file on its volume
                                                      the private key: only in Bitwarden
```

## The database side

`public.create_backup()` answers with an encrypted message and a row count per table, for the
signed-in user's own rows. It reads weigh-ins and Unpublished days without the authenticator code, which
reading those tables directly still needs. With no key set it refuses.

The public key is one row in `backup.public_key`. No API role can use the `backup` schema, and it must
never be exposed. `scripts/verify-backup.sql` checks all of this, and that a backup holds every column.

A new table of Irreplaceable data must be added to the function, `BACKUP_TABLES` in
`scripts/checker/checker.py` and `counts()` in its tests, `scripts/verify-backup.sql` and the definition in `CONTEXT.md`. A new column in a
table already there needs nothing.

## Making the key pair

In your own terminal, because it shows the private key:

```powershell
bun run backup:key          # for the local database
bun run backup:key --live   # for hosted
```

It shows the private key once. Save all of it in Bitwarden, type `saved`, and the database is given the public
key. Anything else changes nothing. The private key is written nowhere else, apart from a temporary folder on
this computer that is deleted before the key is shown.

**Losing the private key makes every backup useless.** Running the command again replaces the key for
later backups only, so keep the old private key for as long as there are files made with it.

## The files

They are in `backups/` on the checker's volume, beside its state file: `backup-2026-12-28.asc`, named by
**Local day**. The newest 52 are kept.

- The morning check makes one when the newest is 7 days old or more. A failed one is tried again the
  next morning. It does not stop the ping: the message about an old backup covers it.
- A file gets its name only once it is whole, so a partly written one is never counted.
- The row counts are in the file as a comment. They are all the checker can know about it, and only a
  restore proves that a backup works.
- Losing Railway loses the backups but not the data.

A file is an ordinary OpenPGP message, so `gpg` opens it with the private key. Inside is JSON: a `format`
number, when it was made, and the rows of each table. Do not leave either on disk afterwards.

```powershell
gpg --import private-key.asc
gpg --decrypt backup-2026-12-28.asc
```

## The messages

| Message                                      | When                                                       |
| -------------------------------------------- | ---------------------------------------------------------- |
| Backup: the newest is 9 days old             | The newest is over 8 days old, or there has never been one |
| Backup of books: none left, ...              | A table has none, and an earlier backup has some           |
| Backup of weigh-ins: over 10% fewer than ... | Weigh-ins dropped by more than 10% since the backup before |

They never give a row count. Each repeats daily:

- **An empty table**, until it has rows again, or until no kept backup has any. Unpublished days are the exception, because
  you may have republished them all: that message clears at the next backup.
- **A drop in weigh-ins**, until the next backup, because it compares the newest with the one before. It then clears
  **whether or not the rows came back**.

If the loss is real, restore from a file made before it: there is a year of them.

If the log says `The weekly backup failed: Supabase refused the request`, the likely causes are that no key is
set or that the migration is not applied.

If the log says that the backup of a day could not be read, that file is damaged. The checker does not ping until it
is deleted.
