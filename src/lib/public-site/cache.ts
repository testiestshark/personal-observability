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
