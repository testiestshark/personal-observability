import { Link } from "@tanstack/react-router";
import { ChevronRight, Dumbbell } from "lucide-react";

import { workoutHeader } from "@/lib/health/workout";
import type {
  PublishedWorkoutsPage,
  PublishedWorkoutSummary,
} from "@/lib/public-site/published-workouts";
import { workoutSummaryLine } from "@/lib/public-site/summary-lines";

/** One page of the public workout list. `result` is null when it could not be read. */
export function PublishedWorkouts({
  result,
  page,
}: {
  result: PublishedWorkoutsPage | null;
  page: number;
}) {
  if (result === null) {
    return <p className="ph-note">Workouts can't be shown right now.</p>;
  }

  return (
    <>
      {result.workouts.length === 0 ? (
        <p className="ph-note">
          {page === 1 ? "No workouts are published yet." : "There are no workouts this far back."}
        </p>
      ) : (
        <ul className="pp-list">
          {result.workouts.map((workout) => {
            const header = workoutHeader(workout);
            return (
              <li key={workout.id}>
                <Link to="/workouts/$id" params={{ id: workout.id }} className="pp-item">
                  <span className="ph-badge">
                    <Dumbbell aria-hidden="true" />
                  </span>
                  <span className="ph-rowtext">
                    <time dateTime={header.localDay} className="pp-when">
                      {header.dateLabel}
                    </time>
                    <span className="ph-rowtitle">{header.title}</span>
                    <span className="ph-rowdetail">{workoutSummaryLine(workout)}</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="ph-chevron" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {(page > 1 || result.hasOlder) && (
        <nav aria-label="Workout pages" className="pp-pages">
          {page > 1 ? (
            <Link
              to="/workouts"
              search={page === 2 ? {} : { page: page - 1 }}
              className="ph-latest"
            >
              Newer
            </Link>
          ) : (
            <span />
          )}
          {result.hasOlder && (
            <Link to="/workouts" search={{ page: page + 1 }} className="ph-latest">
              Older
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
