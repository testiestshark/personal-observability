import { Link } from "@tanstack/react-router";

import { formatKg, formatWorkoutDuration, workoutHeader } from "@/lib/health/workout";
import type {
  PublishedWorkoutsPage,
  PublishedWorkoutSummary,
} from "@/lib/public-site/published-workouts";

const pageLinkClass = "text-foreground underline underline-offset-4";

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

/** One page of the public workout list. `result` is null when it could not be read. */
export function PublishedWorkouts({
  result,
  page,
}: {
  result: PublishedWorkoutsPage | null;
  page: number;
}) {
  if (result === null) {
    return <p className="text-sm text-muted-foreground">Workouts can't be shown right now.</p>;
  }

  return (
    <>
      {result.workouts.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {page === 1 ? "No workouts are published yet." : "There are no workouts this far back."}
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {result.workouts.map((workout) => {
            const header = workoutHeader(workout);
            return (
              <li key={workout.id}>
                <Link
                  to="/workouts/$id"
                  params={{ id: workout.id }}
                  className="block py-3 text-sm transition-colors hover:bg-muted/40"
                >
                  <span className="flex items-baseline justify-between gap-4">
                    <span className="min-w-0 truncate font-medium text-foreground">
                      {header.title}
                    </span>
                    <time dateTime={header.localDay} className="shrink-0 text-muted-foreground">
                      {header.dateLabel}
                    </time>
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {workoutSummaryLine(workout)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {(page > 1 || result.hasOlder) && (
        <nav aria-label="Workout pages" className="mt-6 flex justify-between text-sm">
          {page > 1 ? (
            <Link
              to="/workouts"
              search={page === 2 ? {} : { page: page - 1 }}
              className={pageLinkClass}
            >
              Newer
            </Link>
          ) : (
            <span />
          )}
          {result.hasOlder && (
            <Link to="/workouts" search={{ page: page + 1 }} className={pageLinkClass}>
              Older
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
