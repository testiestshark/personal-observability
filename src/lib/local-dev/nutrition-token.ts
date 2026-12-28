import { createHash, randomBytes } from "node:crypto";

/** Whether a command such as `bun run nutrition:token` was asked for hosted, or null when the arguments make no sense. */
export function parseLiveFlag(args: string[]): boolean | null {
  if (args.length === 0) return false;
  return args.length === 1 && args[0] === "--live" ? true : null;
}

/** A new token for the phone, and the hash of it that the database keeps. */
export function createNutritionToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: createHash("sha256").update(token, "utf8").digest("hex") };
}

/**
 * SQL that makes `hash` the only token, for the published owner. It returns their id, so no
 * row back means that no owner is set and nothing was changed.
 */
export function replaceTokenSql(hash: string): string {
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error("Not a SHA-256 hash.");
  return `insert into ingestion.nutrition_token (user_id, token_hash)
    select user_id, decode('${hash}', 'hex') from publishing.published_owner
    on conflict (singleton) do update set
      user_id = excluded.user_id, token_hash = excluded.token_hash, created_at = now()
    returning user_id`;
}
