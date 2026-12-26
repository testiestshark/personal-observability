import { formatKilometres, MIN_SHOWN_DISTANCE_METERS } from "@/lib/health/format";
import { formatAveragePace } from "@/lib/health/garmin-activity";
import { formatKg, formatWorkoutDuration } from "@/lib/health/workout";

import type { PublishedRunSummary } from "./published-runs";
import type { PublishedWorkoutSummary } from "./published-workouts";

/** Distance, time and pace, leaving out what the run does not have. */
export function runSummaryLine(run: PublishedRunSummary): string {
  const parts: string[] = [];
  const distance =
    run.distanceMeters !== null && run.distanceMeters >= MIN_SHOWN_DISTANCE_METERS
      ? run.distanceMeters
      : null;
  if (distance !== null) parts.push(formatKilometres(distance));
  if (run.durationSeconds !== null) parts.push(`${Math.round(run.durationSeconds / 60)} min`);
  if (distance !== null && run.durationSeconds !== null)
    parts.push(formatAveragePace(run.durationSeconds, distance));
  return parts.join(" · ");
}

/** The totals a workout has, on one line. One it lacks is left out, not shown as a dash. */
export function workoutSummaryLine({
  durationSeconds,
  activeSets,
  totalVolumeKg,
}: PublishedWorkoutSummary): string {
  return [
    durationSeconds === null ? null : formatWorkoutDuration(durationSeconds),
    activeSets === null ? null : `${activeSets} ${activeSets === 1 ? "set" : "sets"}`,
    totalVolumeKg === null ? null : formatKg(totalVolumeKg),
  ]
    .filter((part) => part !== null)
    .join(" · ");
}
