# The backup is encrypted by the database before it leaves

Weigh-ins exist nowhere but the database, so a weekly unattended backup has to read them. Yet the
database refuses `weight_entries` and `unpublished_days` to any session that has not entered the
authenticator code (#213), and nobody is there to enter one. We decided (2026-12-27, #167) that one
narrow database function may read past that rule, because it returns the **Irreplaceable data**
([CONTEXT.md](../../CONTEXT.md)) already encrypted to a public key. The worker that stores the
file never holds anything readable. The private key is only in the owner's password manager.

## Considered options

- **A read-only credential that returns plain data.** Simpler to restore, but whoever took it from
  the worker could read every weigh-in, which is what #213 set out to prevent.
- **A command the owner runs, entering the code.** It keeps the rule whole, but a backup that needs
  remembering stops once building stops.
- **A private GitHub repository for the files.** It would outlive the hosting account, at the cost
  of another repository and key. The files stay on the worker's Railway volume instead. Losing
  Railway loses the backups but not the data, and losing Supabase leaves the backups.

## Consequences

- **Losing the private key makes every backup useless.** Nothing in the system can recover it.
- **The public key is part of the security boundary.** Whoever can replace it can read the next
  backup, so no API role may read or change it. Only the owner sets it, with SQL.
- **The function may return ciphertext and row counts, and nothing else.** It answers only for the
  signed-in user, and `anon` cannot run it. Any change to it is a security change.
- **The worker cannot check what is inside a file.** It relies on the row counts, and only a restore
  proves that a backup works.
