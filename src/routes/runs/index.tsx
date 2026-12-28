import { createFileRoute } from "@tanstack/react-router";

import { PublicPage } from "@/components/public-page";
import { publicPageLinks } from "@/components/public-page-links";
import { PublishedRuns } from "@/components/published-runs";
import { publicHead } from "@/lib/public-site/brand";
import { publicPageHeaders } from "@/lib/public-site/cache";
import { getPublishedRuns } from "@/lib/public-site/published-runs.functions";

export const Route = createFileRoute("/runs/")({
  loader: async () => ({ runs: await getPublishedRuns() }),
  headers: ({ loaderData }) => publicPageHeaders(loaderData?.runs != null),
  head: () => ({ ...publicHead("Published runs, newest first.", "Runs"), links: publicPageLinks }),
  component: PublicRuns,
});

/** Part of the public site: it loads only from published views. */
function PublicRuns() {
  const { runs } = Route.useLoaderData();

  return (
    <PublicPage back={{ to: "/", label: "Home" }} title="Runs">
      <PublishedRuns runs={runs} />
    </PublicPage>
  );
}
