import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";

import { PublishedWorkouts } from "@/components/published-workouts";
import { publicPageHeaders } from "@/lib/public-site/cache";
import { workoutsPageFromSearch } from "@/lib/public-site/published-workouts";
import { getPublishedWorkouts } from "@/lib/public-site/published-workouts.functions";

export const Route = createFileRoute("/workouts/")({
  // The first page has no number. `page` is set to undefined rather than left out: the
  // router keeps the raw value of a key this does not return, and `?page=abc` would fail.
  validateSearch: (search: Record<string, unknown>): { page?: number | undefined } => {
    const page = workoutsPageFromSearch(search["page"]);
    return { page: page === 1 ? undefined : page };
  },
  loaderDeps: ({ search }) => ({ page: search.page ?? 1 }),
  loader: async ({ deps: { page } }) => ({
    page,
    result: await getPublishedWorkouts({ data: { page } }),
  }),
  headers: ({ loaderData }) => publicPageHeaders(loaderData?.result != null),
  head: () => ({
    meta: [
      { title: "Workouts — Personal Observability" },
      { name: "description", content: "Every strength workout, with its exercises and sets." },
    ],
  }),
  component: PublicWorkouts,
});

/** The public workout list. Anyone can open it, so it loads only from published views. */
function PublicWorkouts() {
  const { page, result } = Route.useLoaderData();

  return (
    <main className="min-h-screen bg-background px-5 py-12 text-foreground">
      <div className="mx-auto w-full max-w-xl">
        <Link
          to="/"
          className="mb-5 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          Home
        </Link>
        <h1 className="mb-6 font-display text-2xl leading-tight">Workouts</h1>
        <PublishedWorkouts result={result} page={page} />
      </div>
    </main>
  );
}
