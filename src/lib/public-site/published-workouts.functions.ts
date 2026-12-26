import { createServerFn } from "@tanstack/react-start";

import type { WorkoutDetail } from "@/lib/health/workout";

import {
  PUBLISHED_WORKOUTS_PER_PAGE,
  type PublishedWorkoutsPage,
  toWorkoutDetail,
  toWorkoutsPage,
  workoutIdSchema,
  workoutsPageSchema,
} from "./published-workouts";

const WORKOUT_COLUMNS =
  "id, day, name, started_at, duration_seconds, active_sets, total_reps, total_volume_kg" as const;

/**
 * One page of the owner's workouts, newest first, as anyone may see them. Null when the
 * read fails: the page then says so rather than failing.
 */
export const getPublishedWorkouts = createServerFn({ method: "GET" })
  .validator((data: { page: number }) => ({ page: workoutsPageSchema.parse(data.page) }))
  .handler(async ({ data: { page } }): Promise<PublishedWorkoutsPage | null> => {
    const { createPublishedClient } = await import("./published-client.server");
    const from = (page - 1) * PUBLISHED_WORKOUTS_PER_PAGE;
    const { data, error } = await createPublishedClient()
      .from("workouts")
      .select(WORKOUT_COLUMNS)
      .order("started_at", { ascending: false })
      .order("id")
      // Both ends are included, so this asks for one row more than a page holds.
      .range(from, from + PUBLISHED_WORKOUTS_PER_PAGE);

    if (error) {
      console.error("Could not load published workouts:", error.message);
      return null;
    }
    return toWorkoutsPage(data);
  });

/**
 * One published workout with its exercises and sets, or null when there is none: a
 * workout on an unpublished day and one that never existed get the same answer. Read in
 * one request, so a sync replacing the exercises cannot leave a mix of old and new.
 */
export const getPublishedWorkout = createServerFn({ method: "GET" })
  .validator((data: { id: string }) => ({ id: workoutIdSchema.parse(data.id) }))
  .handler(async ({ data: { id } }): Promise<WorkoutDetail | null> => {
    const { createPublishedClient } = await import("./published-client.server");
    const { data, error } = await createPublishedClient()
      .from("workouts")
      .select(
        `${WORKOUT_COLUMNS},
        workout_exercises (id, position, title, notes, superset_id,
          workout_sets (id, position, type, weight_kg, reps, rpe, distance_meters, duration_seconds, custom_metric))`,
      )
      .eq("id", id)
      .maybeSingle();

    if (error) {
      // Logged, not passed on: the error a visitor gets carries no database detail.
      console.error("Could not load a published workout:", error.message);
      throw new Error("The workout could not be loaded.");
    }
    return data ? toWorkoutDetail(data) : null;
  });
