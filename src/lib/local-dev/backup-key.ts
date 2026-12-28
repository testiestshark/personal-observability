/** What `gpg --generate-key` is told. `pgcrypto` encrypts only to a key with a separate encryption subkey. */
export const KEY_PARAMETERS = `%no-protection
Key-Type: RSA
Key-Length: 3072
Key-Usage: sign
Subkey-Type: RSA
Subkey-Length: 3072
Subkey-Usage: encrypt
Name-Real: Personal Observability backup
Expire-Date: 0
%commit
`;

/** Where Git for Windows keeps its own gpg, given `git --exec-path`. */
export function gitGpgPath(execPath: string): string | null {
  const root = /^(.+)\/[^/]+\/libexec\/git-core\/?$/.exec(execPath.trim().replaceAll("\\", "/"));
  return root ? `${root[1]}/usr/bin/gpg.exe` : null;
}

/** The first tag byte of an OpenPGP public key packet, in the old and the new packet format. */
function isPublicKey([tag]: Uint8Array): boolean {
  return tag !== undefined && ((tag & 0xfc) === 0x98 || tag === 0xc6);
}

/**
 * SQL that makes `publicKey` the only backup key. It encrypts a word to it first, so a key the
 * backup could not use is refused and the old one stays. It returns one row, `backup_key_set`.
 */
export function replaceBackupKeySql(publicKey: Uint8Array): string {
  // A private key also starts a valid OpenPGP file, and must never reach the database.
  if (!isPublicKey(publicKey)) throw new Error("Not an OpenPGP public key.");
  return `insert into backup.public_key (key)
    values (decode('${Buffer.from(publicKey).toString("base64")}', 'base64'))
    on conflict (singleton) do update set key = excluded.key, created_at = now()
    returning case when extensions.pgp_pub_encrypt('test', key) is not null
      then 'backup_key_set' end as result`;
}
