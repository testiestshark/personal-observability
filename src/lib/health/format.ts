import { formatStale, isWorkerStale } from "@/lib/sync/freshness";

import type { FitnessActivity } from "./health.functions";

const londonTime = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/London",
});

export function formatCalories(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : `${value.toLocaleString("en-GB")} kcal`;
}

export function formatSleep(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  const totalMinutes = Math.round(value / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${minutes}m`;
}

export function formatSleepWindow(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  if (!start || !end) return "—";
  return `${londonTime.format(new Date(start))}–${londonTime.format(new Date(end))}`;
}

export function formatHeartRate(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : `${value} bpm`;
}

export function formatActivityType(value: string): string {
  return value.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
}

export function formatActivityTime(value: string): string {
  return londonTime.format(new Date(value));
}

/** Under this distance an activity's distance and pace are noise, so neither is shown. */
export const MIN_SHOWN_DISTANCE_METERS = 100;

/** Kilometres, up to two decimals: "5 km", "5.02 km". "—" when unknown. */
export function formatKilometres(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters)) return "—";
  return `${(meters / 1000).toLocaleString("en-GB", { maximumFractionDigits: 2 })} km`;
}

export function formatActivitySummary(activity: FitnessActivity): string {
  const parts: string[] = [];
  if (activity.durationSeconds !== null)
    parts.push(`${Math.round(activity.durationSeconds / 60)} min`);
  if (activity.distanceMeters !== null && activity.distanceMeters >= MIN_SHOWN_DISTANCE_METERS) {
    parts.push(formatKilometres(activity.distanceMeters));
  }
  if (activity.caloriesKcal !== null) parts.push(`${activity.caloriesKcal} kcal`);
  if (activity.averageHeartRateBpm !== null) parts.push(`${activity.averageHeartRateBpm} bpm avg`);
  if (activity.totalSets !== null) parts.push(`${activity.totalSets} sets`);
  if (activity.totalReps !== null) parts.push(`${activity.totalReps} reps`);
  return parts.length ? parts.join(" · ") : formatActivityType(activity.type);
}

export function formatSyncTime(value: string | null | undefined): string | null {
  if (!value) return null;
  return `Updated ${londonTime.format(new Date(value))}`;
}

/**
 * The first London day MyFitnessPal passed food to Garmin. See CONTEXT.md. The view
 * published.daily_calories has the same date, and format.test.ts fails if they differ.
 */
export const MFP_LINK_DATE = "2026-09-28";

function isMissing(value: number | null | undefined): value is null | undefined {
  return value === null || value === undefined;
}

/** Why a day has no Calories eaten. */
export function missingCaloriesEatenNote(day: string, today: string): string {
  if (day < MFP_LINK_DATE) return "Before MFP was linked";
  if (day === today) return "Not logged yet";
  return "Nothing logged";
}

/** The Calories eaten tile's note: the goal, or why the value is missing. */
export function caloriesEatenNote(
  caloriesEaten: number | null | undefined,
  calorieGoal: number | null | undefined,
  day: string,
  today: string,
): string | undefined {
  if (isMissing(caloriesEaten)) return missingCaloriesEatenNote(day, today);
  if (isMissing(calorieGoal)) return undefined;
  return `of ${calorieGoal.toLocaleString("en-GB")}`;
}

/** How full the goal bar is, 0–1; null when there is no bar to draw. */
export function goalProgress(
  caloriesEaten: number | null | undefined,
  calorieGoal: number | null | undefined,
): number | null {
  if (isMissing(caloriesEaten) || isMissing(calorieGoal) || calorieGoal <= 0) return null;
  return Math.min(caloriesEaten / calorieGoal, 1);
}

const syncTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/London",
});

/** The Sources page's per-source line: when a sync last ran, or that none has. */
export function formatSyncStatus(lastSyncedAt: string | null | undefined): string {
  return lastSyncedAt ? `Last synced ${syncTime.format(new Date(lastSyncedAt))}` : "Setup required";
}

/** The Sources page's line for nutrition. The phone sends when food is logged, so it is never Stale. */
export function formatReceivedStatus(receivedAt: string | null): string {
  return receivedAt
    ? `Last received ${syncTime.format(new Date(receivedAt))}`
    : "Nothing received yet";
}

/** The Sources page's line for a source with a Worker run: when it last synced, or that it is Stale. */
export function formatWorkerStatus(lastRunAt: string | null, now: Date): string {
  return isWorkerStale(lastRunAt, now) ? formatStale(lastRunAt, now) : formatSyncStatus(lastRunAt);
}

/**
 * The Sources page's Garmin note. The Worker run says whether sync works, never the data:
 * a Failed run can store days. Setup is only missing when there is neither.
 */
export function formatGarminNote(
  lastRunAt: string | null,
  latestDay: string | null,
  now: Date,
): string {
  if (!lastRunAt && !latestDay)
    return "Run the one-time Garmin setup, then install the hourly scheduled task.";
  const state = isWorkerStale(lastRunAt, now)
    ? "Health and activities have had no recent successful sync"
    : "Automatic health and activity sync is active";
  return latestDay ? `${state}; latest Garmin day is ${latestDay}.` : `${state}.`;
}
