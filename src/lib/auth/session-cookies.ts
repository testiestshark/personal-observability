// How the session cookies are set. Every option is stated here rather than left to
// @supabase/ssr, whose defaults are looser and which ignores a `maxAge` passed to it.
import { isLocalSupabaseUrl } from "@/lib/local-dev/local-dev";

/**
 * How long a device stays signed in without being used. The cookies are written
 * again, and the time starts over, whenever the access token is renewed: on the
 * first use after it expires, so at most once an hour. The refresh token inside has
 * no expiry of its own, so this is the only limit.
 */
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export function sessionCookieOptions(input: {
  supabaseUrl: string;
  /** The `maxAge` Supabase asked for, which is 0 to delete the cookie. */
  requestedMaxAge: number | undefined;
}) {
  return {
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    // `bun run local` serves a phone over plain HTTP, where browsers refuse Secure
    // cookies. Only a Supabase on this machine lifts it, so no hosted build can.
    secure: !isLocalSupabaseUrl(input.supabaseUrl),
    maxAge: input.requestedMaxAge === 0 ? 0 : SESSION_MAX_AGE_SECONDS,
  } as const;
}
