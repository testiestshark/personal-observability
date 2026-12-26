import { z } from "zod";

import type { WorkoutDetail } from "@/lib/health/workout";

/** Rows of the `published` workout views, as the API returns them. */
export type WorkoutRow = {
  id: string;
  day: string;
  name: string | null;
  started_at: string;
  duration_seconds: number | null;
  active_sets: number | null;
  total_reps: number | null;
  total_volume_kg: number | null;
};

export type ExerciseRow = {
  id: string;
  workout_id: string;
  position: number;
  title: string | null;
  notes: string | null;
  superset_id: number | null;
};

export type SetRow = {
  id: string;
  exercise_id: string;
  position: number;
  type: string;
  weight_kg: number | null;
  reps: number | null;
  rpe: number | null;
  distance_meters: number | null;
  duration_seconds: number | null;
  custom_metric: number | null;
};

/** A workout as the public list shows it: the page of its own adds the exercises. */
export type PublishedWorkoutSummary = Omit<WorkoutDetail, "exercises">;

export type PublishedWorkoutsPage = {
  workouts: PublishedWorkoutSummary[];
  /** Whether there is a further page of older workouts. */
  hasOlder: boolean;
};

export const PUBLISHED_WORKOUTS_PER_PAGE = 30;

export const workoutIdSchema = z.string().uuid();

/** Far beyond any real page, and small enough that the row offset stays a valid integer. */
const MAX_PAGE = 10_000;
export const workoutsPageSchema = z.number().int().min(1).max(MAX_PAGE);

/** The list's page from the URL. Anything that is not a page number is the first page. */
export function workoutsPageFromSearch(value: unknown): number {
  const parsed = workoutsPageSchema.safeParse(value);
  return parsed.success ? parsed.data : 1;
}

export function toWorkoutSummary(row: WorkoutRow): PublishedWorkoutSummary {
  return {
    id: row.id,
    name: row.name,
    // Every workout in Hevy is strength training, so the view does not carry the type.
    type: "strength_training",
    localDay: row.day,
    startedAt: row.started_at,
    durationSeconds: row.duration_seconds,
    activeSets: row.active_sets,
    totalReps: row.total_reps,
    totalVolumeKg: row.total_volume_kg,
  };
}

/** One page from its rows, which were read with one extra to see whether more follow. */
export function toWorkoutsPage(rows: readonly WorkoutRow[]): PublishedWorkoutsPage {
  return {
    workouts: rows.slice(0, PUBLISHED_WORKOUTS_PER_PAGE).map(toWorkoutSummary),
    hasOlder: rows.length > PUBLISHED_WORKOUTS_PER_PAGE,
  };
}

export function toWorkoutDetail(
  row: WorkoutRow & {
    workout_exercises: (Omit<ExerciseRow, "workout_id"> & {
      workout_sets: Omit<SetRow, "exercise_id">[];
    })[];
  },
): WorkoutDetail {
  return {
    ...toWorkoutSummary(row),
    exercises: row.workout_exercises.map((exercise) => ({
      id: exercise.id,
      position: exercise.position,
      title: exercise.title,
      notes: exercise.notes,
      supersetId: exercise.superset_id,
      sets: exercise.workout_sets.map((set) => ({
        id: set.id,
        position: set.position,
        type: set.type,
        weightKg: set.weight_kg,
        reps: set.reps,
        rpe: set.rpe,
        distanceMeters: set.distance_meters,
        durationSeconds: set.duration_seconds,
        customMetric: set.custom_metric,
      })),
    })),
  };
}
