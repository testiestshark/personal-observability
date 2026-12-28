import {
  groupSupersets,
  type WorkoutDetail,
  type WorkoutExercise,
  workoutExercises,
  workoutHeader,
} from "@/lib/health/workout";

import { StatGrid } from "./stat-grid";

/**
 * The left rule's colour for each superset colour index: one class per colour
 * (SUPERSET_COLOUR_COUNT), written out in full so Tailwind sees every class.
 * chart-2 to chart-5, not chart-1: in the dark theme chart-1 is a deep blue that
 * barely separates from the card.
 */
const SUPERSET_RULE_CLASSES: readonly string[] = [
  "border-chart-2",
  "border-chart-3",
  "border-chart-4",
  "border-chart-5",
];

/**
 * A workout's totals, exercises and sets, below whatever heading the page gives it. The
 * private page and the public one both show this, so they cannot drift apart.
 */
export function WorkoutBody({ workout }: { workout: WorkoutDetail }) {
  const header = workoutHeader(workout);
  const blocks = groupSupersets(workoutExercises(workout.exercises));
  const stats = [
    { label: "Duration", value: header.duration },
    { label: "Active sets", value: header.activeSets },
    { label: "Total reps", value: header.totalReps },
    { label: "Volume", value: header.volume },
  ];

  return (
    <>
      <StatGrid label="Workout totals" tiles={stats} />

      <section aria-labelledby="exercises-heading" className="mt-6">
        <h2 id="exercises-heading" className="mb-3 font-display text-lg text-foreground">
          Exercises
        </h2>
        {blocks.length === 0 ? (
          <div
            data-surface=""
            className="rounded-2xl border border-dashed border-border bg-muted/30 px-4 py-8 text-center text-xs text-muted-foreground"
          >
            No exercises recorded for this workout
          </div>
        ) : (
          <ol className="space-y-3">
            {blocks.map((block) =>
              block.kind === "single" ? (
                <li key={block.exercise.id}>
                  <ExerciseCard exercise={block.exercise} />
                </li>
              ) : (
                <li
                  key={block.label}
                  className={`border-l-4 pl-3 ${SUPERSET_RULE_CLASSES[block.colour]}`}
                >
                  <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {block.label}
                  </p>
                  <ol aria-label={`${block.label} exercises`} className="space-y-3">
                    {block.exercises.map((exercise) => (
                      <li key={exercise.id}>
                        <ExerciseCard exercise={exercise} />
                      </li>
                    ))}
                  </ol>
                </li>
              ),
            )}
          </ol>
        )}
      </section>
    </>
  );
}

function ExerciseCard({ exercise }: { exercise: WorkoutExercise }) {
  return (
    <div data-surface="" className="rounded-2xl border border-border bg-card p-4 md:p-5">
      <h3 className="text-sm font-medium text-foreground">{exercise.title}</h3>
      {exercise.notes && (
        <p className="mt-1 whitespace-pre-line text-xs text-muted-foreground">{exercise.notes}</p>
      )}
      {exercise.sets.length > 0 && (
        <ol aria-label={`${exercise.title} sets`} className="mt-3 space-y-1.5">
          {exercise.sets.map((set) => (
            <li key={set.id} className="flex items-baseline gap-3 text-sm">
              <span
                className={`w-6 shrink-0 text-center text-xs font-medium tabular-nums ${
                  set.marker ? "text-primary" : "text-muted-foreground"
                }`}
              >
                {set.label}
              </span>
              <span className="min-w-0 text-foreground">
                {set.measurements.length > 0 ? set.measurements.join(" · ") : "—"}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
