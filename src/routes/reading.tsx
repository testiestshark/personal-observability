import { createFileRoute } from "@tanstack/react-router";

import homeCss from "@/components/public-home.css?url";
import { PublicReading } from "@/components/public-reading";
import css from "@/components/public-reading.css?url";
import { PUBLIC_FONT_URL, publicHead } from "@/lib/public-site/brand";
import { publicPageHeaders } from "@/lib/public-site/cache";
import {
  getCurrentlyReading,
  getFinishedBooks,
  getWantToRead,
} from "@/lib/public-site/published-reading.functions";

export const Route = createFileRoute("/reading")({
  loader: async () => {
    const [current, finished, wanted] = await Promise.all([
      getCurrentlyReading(),
      getFinishedBooks(),
      getWantToRead(),
    ]);
    return { current, finished, wanted };
  },
  headers: ({ loaderData }) =>
    publicPageHeaders(
      loaderData?.current != null && loaderData.finished !== null && loaderData.wanted !== null,
    ),
  head: () => ({
    ...publicHead(
      "The books being read, every finished book by year, and the books the owner wants to read.",
      "Reading",
    ),
    // The home page's stylesheet first: the reading page's own builds on it.
    links: [
      { rel: "stylesheet", href: PUBLIC_FONT_URL },
      { rel: "stylesheet", href: homeCss },
      { rel: "stylesheet", href: css },
    ],
  }),
  component: Page,
});

/** The public reading page. Anyone can open it, so it loads only from published views. */
function Page() {
  const { current, finished, wanted } = Route.useLoaderData();
  return <PublicReading current={current} finished={finished} wanted={wanted} />;
}
