import { describe, expect, it } from "vitest";

import { groupSupersets, workoutExercises, workoutHeader } from "@/lib/health/workout";

import {
  PUBLISHED_WORKOUTS_PER_PAGE,
  toWorkoutDetail,
  toWorkoutsPage,
  type WorkoutRow,
  workoutsPageFromSearch,
} from "./published-workouts";

const row = (overrides: Partial<WorkoutRow> = {}): WorkoutRow => ({
  id: "5b0f7c1e-6f3a-4d34-9c5e-0f7f6a1c2b11",
  day: "2026-10-09",
  name: "Push day",
  // 00:30 in London on the 9th, which is still the 8th in UTC.
  started_at: "2026-10-08T23:30:00+00:00",
  duration_seconds: 3_900,
  active_sets: 12,
  total_reps: 96,
  total_volume_kg: 5_432.5,
  ...overrides,
});

const exerciseRow = (position: number, supersetId: number | null) => ({
  id: `exercise-${position}`,
  position,
  title: `Exercise ${position}`,
  notes: position === 0 ? "Paused reps" : null,
  superset_id: supersetId,
  workout_sets: [
    {
      id: `set-${position}`,
      position: 0,
      type: "warmup",
      weight_kg: 60,
      reps: 8,
      rpe: 7.5,
      distance_meters: 500,
      duration_seconds: 90,
      custom_metric: 20,
    },
  ],
});

describe("toWorkoutsPage", () => {
  it("dates a workout by its stored Local day, not the UTC date it started on", () => {
    const [workout] = toWorkoutsPage([row()]).workouts;
    expect(workoutHeader(workout!)).toMatchObject({
      title: "Push day",
      localDay: "2026-10-09",
      duration: "1h 05m",
      activeSets: "12",
      totalReps: "96",
    });
  });

  it("names an untitled workout the way the private view does", () => {
    const [workout] = toWorkoutsPage([row({ name: null })]).workouts;
    expect(workoutHeader(workout!).title).toBe("Strength training");
  });

  it("holds back the extra row and says older workouts follow", () => {
    const rows = Array.from({ length: PUBLISHED_WORKOUTS_PER_PAGE + 1 }, (_, index) =>
      row({ id: `workout-${index}` }),
    );
    const page = toWorkoutsPage(rows);
    expect(page.hasOlder).toBe(true);
    expect(page.workouts).toHaveLength(PUBLISHED_WORKOUTS_PER_PAGE);
    expect(page.workouts.at(-1)?.id).toBe(`workout-${PUBLISHED_WORKOUTS_PER_PAGE - 1}`);
  });

  it("says nothing older follows an exactly full page", () => {
    const rows = Array.from({ length: PUBLISHED_WORKOUTS_PER_PAGE }, () => row());
    expect(toWorkoutsPage(rows)).toMatchObject({ hasOlder: false });
    expect(toWorkoutsPage(rows).workouts).toHaveLength(PUBLISHED_WORKOUTS_PER_PAGE);
  });
});

describe("toWorkoutDetail", () => {
  it("carries every measurement of a set, and the exercise's note", () => {
    const detail = toWorkoutDetail({ ...row(), workout_exercises: [exerciseRow(0, null)] });
    const [exercise] = workoutExercises(detail.exercises);
    expect(exercise).toMatchObject({ title: "Exercise 0", notes: "Paused reps" });
    expect(exercise?.sets[0]).toMatchObject({
      label: "W",
      measurements: ["60 kg x 8", "500 m", "1 min 30 s", "20", "RPE 7.5"],
    });
  });

  it("letters supersets as the private view does, whatever order the rows arrive in", () => {
    const detail = toWorkoutDetail({
      ...row(),
      // Superset id 0 is a real id, and the first group is lettered A whatever its id.
      workout_exercises: [
        exerciseRow(4, 0),
        exerciseRow(0, 7),
        exerciseRow(2, null),
        exerciseRow(1, 7),
        exerciseRow(3, 0),
      ],
    });
    const blocks = groupSupersets(workoutExercises(detail.exercises));
    expect(
      blocks.map((block) => (block.kind === "superset" ? block.label : block.exercise.title)),
    ).toEqual(["Superset A", "Exercise 2", "Superset B"]);
  });
});

describe("workoutsPageFromSearch", () => {
  it("takes a page number", () => {
    expect(workoutsPageFromSearch(3)).toBe(3);
  });

  it.each([undefined, null, "3", "abc", 0, -1, 1.5, Number.NaN, 1e12])(
    "falls back to the first page for %s",
    (value) => {
      expect(workoutsPageFromSearch(value)).toBe(1);
    },
  );
});
