// Which pages open without a session. An allowlist, so a page is private unless
// it is listed here: a new or mistyped path fails closed. Matching on a "/me"
// prefix instead would not, because the router ignores case ("/ME/weight").
const PUBLIC_SITE_PATHS: ReadonlySet<string> = new Set(["/"]);
const PUBLIC_PATHS: ReadonlySet<string> = new Set([...PUBLIC_SITE_PATHS, "/login"]);

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.has(pathname);
}

/**
 * Whether a page's response may depend on who is asking. The public site's must not:
 * its pages are cached for everyone, and router context is written into the HTML, so
 * looking the user up there would put the owner's id and email in a shared copy.
 */
export function readsSession(pathname: string): boolean {
  return !PUBLIC_SITE_PATHS.has(pathname);
}

/** Where to send this request instead, or null to let it through. */
export function guardRedirect(pathname: string, signedIn: boolean): "/login" | "/me" | null {
  if (!signedIn && !isPublicPath(pathname)) return "/login";
  if (signedIn && pathname === "/login") return "/me";
  return null;
}

/** Where "Go home" leads: the private app's day view, or the public page. */
export function homePath(pathname: string): "/" | "/me" {
  return isPublicPath(pathname) ? "/" : "/me";
}
