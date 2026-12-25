// Which pages open without a session. An allowlist, so a page is private unless
// it is listed here: a new or mistyped path fails closed. Matching on a "/me"
// prefix instead would not, because the router ignores case ("/ME/weight").
const PUBLIC_PATHS: ReadonlySet<string> = new Set(["/", "/login"]);

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.has(pathname);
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
