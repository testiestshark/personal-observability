import { createFileRoute, Link } from "@tanstack/react-router";

import { CurrentlyReading } from "@/components/currently-reading";
import { PublicDayLog } from "@/components/public-day-log";
import { publicHead, SITE_NAME, SITE_TAGLINE } from "@/lib/public-site/brand";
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
  head: () => publicHead("A daily log of Rhys Frampton's training, health and code."),
  component: PublicHome,
});

const sectionLinkClass =
  "rounded-full border border-border bg-card px-4 py-2 text-sm font-medium transition-colors hover:bg-muted";

/** The public site. Anyone can open it, so it loads only from published views. */
function PublicHome() {
  const { log, reading } = Route.useLoaderData();
  const { day } = Route.useSearch();

  return (
    <main className="public-site min-h-screen bg-background pb-16 text-foreground">
      <header className="mx-auto flex w-full max-w-5xl flex-wrap items-end justify-between gap-x-8 gap-y-5 px-5 pt-14 pb-8 sm:pt-20 sm:pb-10">
        <div>
          <h1 className="text-4xl font-semibold tracking-[-0.04em] sm:text-6xl">{SITE_NAME}</h1>
          <p className="mt-3 text-lg text-muted-foreground">{SITE_TAGLINE}</p>
        </div>
        <nav aria-label="Sections" className="flex gap-2">
          <Link to="/runs" className={sectionLinkClass}>
            Runs
          </Link>
          <Link to="/workouts" className={sectionLinkClass}>
            Workouts
          </Link>
          <Link to="/reading" className={sectionLinkClass}>
            Reading
          </Link>
        </nav>
      </header>
      <CurrentlyReading books={reading} />
      <PublicDayLog log={log} wanted={day} />
      <footer className="mx-auto mt-12 w-full max-w-5xl px-5 text-sm text-muted-foreground">
        Recorded by a Garmin watch, Hevy, GitHub and Goodreads. A day is a London date.
      </footer>
    </main>
  );
}
