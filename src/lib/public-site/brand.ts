/**
 * The site name: what every page title, the installed app and the sign-in page carry,
 * private pages included. "Personal Observability" names the project, never the site.
 */
export const SITE_NAME = "Rhys Frampton";

/** A page's title, in the tab and in link previews: its own name, then the site's. */
export function pageTitle(page: string) {
  return `${page} | ${SITE_NAME}`;
}

/**
 * A public page's `head`: its tab title, and the title and description a link preview
 * shows. `page` is left out on the home page, whose title is the site's name alone.
 */
export function publicHead(description: string, page?: string) {
  const title = page ? pageTitle(page) : SITE_NAME;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:site_name", content: SITE_NAME },
      // What a phone calls the page when it is added to the home screen.
      { name: "apple-mobile-web-app-title", content: SITE_NAME },
    ],
  };
}
