export const PUBLIC_PAGE_MAX_AGE_SECONDS = 300;

/**
 * Cache headers for a page of the public site. Shared caches may keep it, so the page
 * must be the same for everyone (see `readsSession`). A page that could not load its
 * data is not kept, or a brief failure would be shown for five minutes.
 */
export function publicPageHeaders(loaded: boolean): Record<string, string> {
  return {
    "Cache-Control": loaded ? `public, max-age=${PUBLIC_PAGE_MAX_AGE_SECONDS}` : "no-store",
  };
}

/**
 * The home page's headers. They also say whether its published data could be read, which
 * the page itself says in words, so that the checker need not read those. A day with no
 * records was still read. `scripts/checker/checker.py` looks for this name and value.
 */
export function homePageHeaders(loaded: boolean): Record<string, string> {
  return { ...publicPageHeaders(loaded), "X-Published-Data": loaded ? "read" : "unavailable" };
}
