import { createFileRoute } from "@tanstack/react-router";

import { PublicHome } from "@/components/public-home";
import css from "@/components/public-home.css?url";
import { publicHead } from "@/lib/public-site/brand";
import { PUBLIC_PAGE_MAX_AGE_SECONDS, publicPageHeaders } from "@/lib/public-site/cache";
import { dayFromSearch, publicLog } from "@/lib/public-site/public-days";
import { getPublishedCalories } from "@/lib/public-site/published-calories.functions";
import { getPublishedGithub } from "@/lib/public-site/published-github.functions";
import { getPublishedHealth } from "@/lib/public-site/published-health.functions";
import {
  getCurrentlyReading,
  getFinishedBooks,
} from "@/lib/public-site/published-reading.functions";
import { getPublishedRuns } from "@/lib/public-site/published-runs.functions";
import { getPublishedSteps } from "@/lib/public-site/published-steps.functions";
import { getPublishedWorkouts } from "@/lib/public-site/published-workouts.functions";

/** The home page's typeface. The root already connects to this host for the rest of the site. */
const FONT = "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&display=swap";

/** As long as a shared cache keeps the page: choosing another day reads nothing new. */
const FRESH_FOR_MS = PUBLIC_PAGE_MAX_AGE_SECONDS * 1000;

export const Route = createFileRoute("/")({
  // `day` is set to undefined rather than left out: the router keeps the raw value of a
  // key this does not return, and `?day=abc` would reach the page.
  validateSearch: (search: Record<string, unknown>): { day?: string | undefined } => ({
    day: dayFromSearch(search["day"]),
  }),
  // The day is not a loader dependency: every day the page covers is loaded at once.
  loader: async () => {
    const [steps, health, calories, github, runs, workouts, reading, finishedBooks] =
      await Promise.all([
        getPublishedSteps(),
        getPublishedHealth(),
        getPublishedCalories(),
        getPublishedGithub(),
        getPublishedRuns(),
        getPublishedWorkouts({ data: { page: 1 } }),
        getCurrentlyReading(),
        getFinishedBooks(),
      ]);
    // Built here, so the page is sent its days and not every run there has ever been.
    const log = publicLog({
      steps,
      health,
      calories,
      github,
      runs,
      workouts: workouts?.workouts ?? null,
      finishedBooks,
    });
    return { log, reading };
  },
  staleTime: FRESH_FOR_MS,
  headers: ({ loaderData }) =>
    publicPageHeaders(loaderData?.log.unavailable.length === 0 && loaderData.reading !== null),
  head: () => ({
    ...publicHead("A daily log of Rhys Frampton's training, health and code."),
    links: [
      { rel: "stylesheet", href: FONT },
      { rel: "stylesheet", href: css },
    ],
  }),
  component: Page,
});

function Page() {
  const { log, reading } = Route.useLoaderData();
  const { day } = Route.useSearch();
  return <PublicHome log={log} reading={reading} wanted={day} />;
}
