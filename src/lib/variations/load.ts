import { notFound } from "@tanstack/react-router";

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

/** Look 0 is "Signal"; 1 to 5 are the variations on it being tried. */
export type Look = 0 | 1 | 2 | 3 | 4 | 5;
export type LookRoute = "/v/0" | "/v/1" | "/v/2" | "/v/3" | "/v/4" | "/v/5";

export function lookSearch(search: Record<string, unknown>): { day?: string | undefined } {
  return { day: dayFromSearch(search["day"]) };
}

/** Exactly what the home page loads. A production build has no such page. */
export async function loadLook() {
  if (!import.meta.env.DEV) throw notFound();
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
}

const FONT = "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&display=swap";

export function lookHead(look: Look, name: string, css: string) {
  return {
    meta: [{ title: `${look}. ${name}` }],
    links: [
      { rel: "stylesheet", href: FONT },
      { rel: "stylesheet", href: css },
    ],
  };
}
