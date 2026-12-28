import homeCss from "./public-home.css?url";
import pageCss from "./public-page.css?url";

/** The public pages' typeface. The root already connects to this host for the rest of the site. */
export const PUBLIC_FONT =
  "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&display=swap";

/**
 * The stylesheets a page built on `PublicPage` needs, for its route's `head`. The home
 * page's sheet comes first: it holds the colours, the backdrops and the buttons.
 */
export const publicPageLinks = [
  { rel: "stylesheet", href: PUBLIC_FONT },
  { rel: "stylesheet", href: homeCss },
  { rel: "stylesheet", href: pageCss },
];
