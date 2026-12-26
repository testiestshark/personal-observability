import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { WorkoutDetail } from "@/lib/health/workout";

import { WorkoutBody } from "./workout-body";

const exercise = (position: number, title: string, supersetId: number | null, notes?: string) => ({
  id: `exercise-${position}`,
  position,
  title,
  notes: notes ?? null,
  supersetId,
  sets: [
    {
      id: `set-${position}`,
      position: 0,
      type: "normal",
      weightKg: 60,
      reps: 8,
      rpe: null,
      distanceMeters: null,
      durationSeconds: null,
      customMetric: null,
    },
  ],
});

const workout: WorkoutDetail = {
  id: "w1",
  name: "Push day",
  type: "strength_training",
  localDay: "2026-10-08",
  startedAt: "2026-10-08T17:42:00Z",
  durationSeconds: 3_900,
  activeSets: 12,
  totalReps: 96,
  totalVolumeKg: 5_000,
  exercises: [
    exercise(0, "Bench Press", null, "Paused reps"),
    exercise(1, "Push Down", 0),
    exercise(2, "Lateral Raise", 0),
  ],
};

describe("WorkoutBody", () => {
  it("shows the totals, and each exercise with its note and sets", () => {
    render(<WorkoutBody workout={workout} />);
    expect(screen.getByRole("region", { name: "Workout totals" })).toHaveTextContent("1h 05m");
    expect(screen.getByText("Paused reps")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Bench Press sets" })).toHaveTextContent("60 kg x 8");
  });

  it("groups a superset's exercises under its letter, and leaves the others out of it", () => {
    render(<WorkoutBody workout={workout} />);
    const superset = within(screen.getByRole("list", { name: "Superset A exercises" }));
    expect(superset.getByRole("heading", { name: "Push Down" })).toBeInTheDocument();
    expect(superset.getByRole("heading", { name: "Lateral Raise" })).toBeInTheDocument();
    expect(superset.queryByRole("heading", { name: "Bench Press" })).not.toBeInTheDocument();
  });

  it("says so when a workout has no exercises", () => {
    render(<WorkoutBody workout={{ ...workout, exercises: [] }} />);
    expect(screen.getByText(/no exercises recorded/i)).toBeInTheDocument();
  });
});
