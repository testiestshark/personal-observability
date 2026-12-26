// How the session cookies are set. Every option is stated here, so a library default
// cannot change it. Applied as each cookie is written, because @supabase/ssr ignores
// a `maxAge` passed in its own `cookieOptions`.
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

type CookieToSet = { name: string; value: string; options: { maxAge?: number } };

/** `<name>.0`, `<name>.1` and so on are parts of one long session. */
function sessionName(cookieName: string): string {
  return cookieName.replace(/\.\d+$/, "");
}

/**
 * Adds the parts of a session that Supabase left out because their value had not
 * changed, so that every part's 30 days start over together.
 */
export function withUnchangedChunks(
  cookiesToSet: CookieToSet[],
  current: Record<string, string>,
): CookieToSet[] {
  const listed = new Set(cookiesToSet.map(({ name }) => name));
  const renewed = new Set(
    cookiesToSet.filter(({ options }) => options.maxAge !== 0).map(({ name }) => sessionName(name)),
  );
  const unchanged = Object.entries(current)
    .filter(([name]) => !listed.has(name) && renewed.has(sessionName(name)))
    .map(([name, value]) => ({ name, value, options: {} }));
  return [...cookiesToSet, ...unchanged];
}
