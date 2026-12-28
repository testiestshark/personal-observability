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

/** One of the three looks the home page is being tried in. */
export type Look = 1 | 2 | 3;
export type LookRoute = "/v/1" | "/v/2" | "/v/3";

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

const FONTS: Record<Look, string> = {
  1: "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&display=swap",
  2: "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&display=swap",
  3: "https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&family=Barlow+Condensed:wght@500;600;700&display=swap",
};

export function lookHead(look: Look, name: string, css: string) {
  return {
    meta: [{ title: `${look}. ${name}` }],
    links: [
      { rel: "stylesheet", href: FONTS[look] },
      { rel: "stylesheet", href: css },
    ],
  };
}
