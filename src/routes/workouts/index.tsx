import { createFileRoute } from "@tanstack/react-router";

import { PublicPage } from "@/components/public-page";
import { publicPageLinks } from "@/components/public-page-links";
import { PublishedWorkouts } from "@/components/published-workouts";
import { publicHead } from "@/lib/public-site/brand";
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
    ...publicHead("Every strength workout, with its exercises and sets.", "Workouts"),
    links: publicPageLinks,
  }),
  component: PublicWorkouts,
});

/** The public workout list. Anyone can open it, so it loads only from published views. */
function PublicWorkouts() {
  const { page, result } = Route.useLoaderData();

  return (
    <PublicPage back={{ to: "/", label: "Home" }} title="Workouts">
      <PublishedWorkouts result={result} page={page} />
    </PublicPage>
  );
}
