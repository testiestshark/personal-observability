import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";

import { PublishedRuns } from "@/components/published-runs";
import { publicPageHeaders } from "@/lib/public-site/cache";
import { getPublishedRuns } from "@/lib/public-site/published-runs.functions";

export const Route = createFileRoute("/runs/")({
  loader: async () => ({ runs: await getPublishedRuns() }),
  headers: ({ loaderData }) => publicPageHeaders(loaderData?.runs != null),
  head: () => ({
    meta: [
      { title: "Runs — Personal Observability" },
      { name: "description", content: "Every published run, newest first." },
    ],
  }),
  component: PublicRuns,
});

/** Part of the public site: it loads only from published views. */
function PublicRuns() {
  const { runs } = Route.useLoaderData();

  return (
    <main className="min-h-screen bg-background px-5 py-12 text-foreground">
      <div className="mx-auto w-full max-w-md">
        <Link
          to="/"
          className="mb-5 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          Home
        </Link>
        <h1 className="mb-4 font-display text-2xl leading-tight">Runs</h1>
        <PublishedRuns runs={runs} />
      </div>
    </main>
  );
}
