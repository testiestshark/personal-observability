import type { PublishedWorkoutSummary } from "@/lib/public-site/published-workouts";
import { shiftDay } from "@/lib/weight/units";

import type { PublishedCaloriesDay } from "./published-calories";
import type { PublishedGithubAccount, PublishedGithubDay } from "./published-github";
import type { PublishedHealthDay } from "./published-health";
import type { FinishedBook } from "./published-reading";
import type { PublishedRunSummary } from "./published-runs";
import type { PublishedStepsDay } from "./published-steps";

/** How many consecutive days the public home page covers, ending at the newest with data. */
export const PUBLIC_DAYS = 30;

/** What the page reads. A source is null when its read failed, which is not "no data". */
export type PublicSources = {
  steps: PublishedStepsDay[] | null;
  health: PublishedHealthDay[] | null;
  calories: PublishedCaloriesDay[] | null;
  github: PublishedGithubDay[] | null;
  runs: PublishedRunSummary[] | null;
  workouts: PublishedWorkoutSummary[] | null;
  finishedBooks: FinishedBook[] | null;
};

export type PublicSource = keyof PublicSources;

/**
 * Everything published for one date. The date is a Local day for every source but
 * GitHub, whose day is a UTC date: the two are matched by date, as Unpublished days are.
 * A value the day does not have is null or an empty list, which is not the same as 0.
 */
export type PublicDay = {
  day: string;
  steps: number | null;
  health: PublishedHealthDay | null;
  calories: PublishedCaloriesDay | null;
  github: PublishedGithubAccount[];
  /** Earliest first. */
  runs: PublishedRunSummary[];
  /** Earliest first. */
  workouts: PublishedWorkoutSummary[];
  /** The books whose Finish date this is. An Unpublished day still has them. */
  finishedBooks: FinishedBook[];
};

export type PublicLog = {
  /** Newest first, with no gaps: a date with nothing published is still a day here. */
  days: PublicDay[];
  /** The sources that could not be read. */
  unavailable: PublicSource[];
};

const byStart = (a: { startedAt: string }, b: { startedAt: string }) =>
  a.startedAt.localeCompare(b.startedAt);

/** The sources as one run of days, so the page can show a day at a time. */
export function publicLog(sources: PublicSources): PublicLog {
  const steps = new Map((sources.steps ?? []).map((row) => [row.day, row.steps]));
  const health = new Map((sources.health ?? []).map((row) => [row.day, row]));
  const calories = new Map((sources.calories ?? []).map((row) => [row.day, row]));
  const github = new Map((sources.github ?? []).map((row) => [row.day, row.accounts]));
  const runs = sources.runs ?? [];
  const workouts = sources.workouts ?? [];
  const finishedBooks = sources.finishedBooks ?? [];

  const dated = [
    ...steps.keys(),
    ...health.keys(),
    ...calories.keys(),
    ...github.keys(),
    ...runs.map((run) => run.localDay),
    ...workouts.map((workout) => workout.localDay),
    ...finishedBooks.flatMap(({ finishedOn }) => finishedOn ?? []),
  ];
  const unavailable = (Object.keys(sources) as PublicSource[]).filter(
    (source) => sources[source] === null,
  );
  if (dated.length === 0) return { days: [], unavailable };

  const newest = dated.reduce((latest, day) => (day > latest ? day : latest));
  const days = Array.from({ length: PUBLIC_DAYS }, (_, back) => {
    const day = shiftDay(newest, -back);
    return {
      day,
      steps: steps.get(day) ?? null,
      health: health.get(day) ?? null,
      calories: calories.get(day) ?? null,
      github: github.get(day) ?? [],
      runs: runs.filter((run) => run.localDay === day).sort(byStart),
      workouts: workouts.filter((workout) => workout.localDay === day).sort(byStart),
      finishedBooks: finishedBooks.filter(({ finishedOn }) => finishedOn === day),
    };
  });
  return { days, unavailable };
}

/** Whether nothing at all is published for the day. */
export function isEmptyDay(day: PublicDay): boolean {
  return (
    day.steps === null &&
    day.health === null &&
    day.calories === null &&
    day.github.length === 0 &&
    day.runs.length === 0 &&
    day.workouts.length === 0 &&
    day.finishedBooks.length === 0
  );
}

const DAY_KEY = /^\d{4}-(0[1-9]|1[0-2])-([12]\d|3[01]|0[1-9])$/;

/** The day asked for in the URL. Anything that is not a day key is no day at all. */
export function dayFromSearch(value: unknown): string | undefined {
  return typeof value === "string" && DAY_KEY.test(value) ? value : undefined;
}

/** The day to show: the one asked for when the page covers it, otherwise the newest. */
export function pickDay(days: PublicDay[], wanted: string | undefined): PublicDay | null {
  return days.find(({ day }) => day === wanted) ?? days[0] ?? null;
}

/** The mean of the values that exist, or null when none does. */
export function average(values: (number | null)[]): number | null {
  const known = values.filter((value) => value !== null);
  if (known.length === 0) return null;
  return known.reduce((sum, value) => sum + value, 0) / known.length;
}

/** The shortest bar a relative chart draws, so its lowest value is still a bar. */
const RELATIVE_FLOOR = 0.2;

/**
 * Each value as a share of the chart's height, 0 to 1, and null where there is none.
 * A count is drawn from zero. A reading such as weight is drawn between the lowest and
 * highest shown (`relative`), because its distance from zero says nothing.
 */
export function barShares(values: (number | null)[], relative = false): (number | null)[] {
  const known = values.filter((value) => value !== null);
  if (known.length === 0) return values.map(() => null);
  const highest = Math.max(...known);
  const lowest = relative ? Math.min(...known) : 0;
  const span = highest - lowest;

  return values.map((value) => {
    if (value === null) return null;
    if (!relative) return highest > 0 ? Math.max(value, 0) / highest : 0;
    return span === 0 ? 1 : RELATIVE_FLOOR + (1 - RELATIVE_FLOOR) * ((value - lowest) / span);
  });
}

const UTC_PARTS = { timeZone: "UTC" } as const;
const WEEKDAY = new Intl.DateTimeFormat("en-GB", { ...UTC_PARTS, weekday: "short" });
const LONG_DAY = new Intl.DateTimeFormat("en-GB", {
  ...UTC_PARTS,
  weekday: "long",
  day: "numeric",
  month: "long",
});
const SHORT_DAY = new Intl.DateTimeFormat("en-GB", {
  ...UTC_PARTS,
  day: "numeric",
  month: "short",
});

/**
 * A day key is a calendar date, not an instant, so it is formatted at midnight UTC in
 * UTC: no clock change or reader's timezone can move it to the day before.
 */
function dateOf(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

/** The pieces of a day's button in the strip: "Sat" and 26. */
export function dayParts(day: string): { weekday: string; dayOfMonth: number } {
  const date = dateOf(day);
  return {
    weekday: WEEKDAY.format(date),
    dayOfMonth: date.getUTCDate(),
  };
}

/** "Saturday 26 December": the selected day's heading. */
export function formatLongDay(day: string): string {
  return LONG_DAY.format(dateOf(day));
}

/** "26 Dec": a chart's end labels and its bars' tooltips. */
export function formatShortDay(day: string): string {
  return SHORT_DAY.format(dateOf(day));
}
