import { createFileRoute, notFound } from "@tanstack/react-router";

import { PublicPage } from "@/components/public-page";
import { publicPageLinks } from "@/components/public-page-links";
import { PublishedRunView } from "@/components/published-run";
import { activityIdSchema } from "@/lib/health/health.functions";
import { publicHead } from "@/lib/public-site/brand";
import { publicPageHeaders } from "@/lib/public-site/cache";
import { getPublishedRun } from "@/lib/public-site/published-runs.functions";

export const Route = createFileRoute("/runs/$id")({
  loader: async ({ params }) => {
    // A malformed id can never match a run; without this the read refuses it with an error.
    if (!activityIdSchema.safeParse(params.id).success) throw notFound();
    const result = await getPublishedRun({ data: { id: params.id } });
    if (result.status === "missing") throw notFound();
    return { result };
  },
  headers: ({ loaderData }) =>
    publicPageHeaders(loaderData?.result.status === "found" && loaderData.result.lapsLoaded),
  head: () => ({
    ...publicHead("One run: its stats, splits and weather.", "Run"),
    links: publicPageLinks,
  }),
  component: PublicRun,
  notFoundComponent: RunNotFound,
});

/** Part of the public site: it loads only from published views. */
function PublicRun() {
  const { result } = Route.useLoaderData();
  return <PublishedRunView result={result} />;
}

function RunNotFound() {
  return (
    <PublicPage back={{ to: "/runs", label: "All runs" }} title="Run not found">
      <p className="ph-note">There is no published run here.</p>
    </PublicPage>
  );
}
