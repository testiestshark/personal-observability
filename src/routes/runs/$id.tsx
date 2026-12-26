import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";

import { PublishedRunView } from "@/components/published-run";
import { activityIdSchema } from "@/lib/health/health.functions";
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
    meta: [
      { title: "Run — Personal Observability" },
      { name: "description", content: "One run: its stats, splits and weather." },
    ],
  }),
  component: PublicRun,
  notFoundComponent: RunNotFound,
});

/** Part of the public site: it loads only from published views. */
function PublicRun() {
  const { result } = Route.useLoaderData();
  return (
    <RunPage>
      <PublishedRunView result={result} />
    </RunPage>
  );
}

function RunNotFound() {
  return (
    <RunPage>
      <h1 className="font-display text-2xl leading-tight">Run not found</h1>
      <p className="mt-2 text-sm text-muted-foreground">There is no published run here.</p>
    </RunPage>
  );
}

function RunPage({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-background px-5 py-12 text-foreground">
      <div className="mx-auto w-full max-w-3xl">
        <Link
          to="/runs"
          className="mb-5 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          All runs
        </Link>
        {children}
      </div>
    </main>
  );
}
