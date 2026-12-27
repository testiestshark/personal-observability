/**
 * The site name: what every page title, the installed app and the sign-in page carry,
 * private pages included. "Personal Observability" names the project, never the site.
 */
export const SITE_NAME = "Rhys Frampton";

/**
 * The public site's typeface, loaded only by its pages. The root route already
 * preconnects to the font host.
 */
const FONT_LINK = {
  rel: "stylesheet",
  href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap",
};

/**
 * A public page's `head`: its tab title, and the title and description a link preview
 * shows. `page` is left out on the home page, whose title is the site's name alone.
 */
export function publicHead(description: string, page?: string) {
  const title = page ? `${page} — ${SITE_NAME}` : SITE_NAME;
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
    links: [FONT_LINK],
  };
}
