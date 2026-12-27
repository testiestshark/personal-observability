// Server-only. The one client the public site reads through (ADR 0002).
import { createClient } from "@supabase/supabase-js";

import { createSupabaseFetch, supabasePublicConfig } from "@/lib/supabase-config.server";

import type { PublishedGithubRow } from "./published-github";
import type { CurrentlyReadingRow, FinishedBookRow, WantToReadRow } from "./published-reading";
import type { PublishedLapRow, PublishedRunRow } from "./published-runs";
import type { PublishedStepsDay } from "./published-steps";
import type { ExerciseRow, SetRow, WorkoutRow } from "./published-workouts";

/**
 * The generated `Database` type covers `public` only, so the `published` schema is
 * described here. `daily_steps` leaves out days with no reading, so `steps` is never null;
 * a `daily_health` day has at least one of its readings, and the rest may be null;
 * a `daily_calories` day may lack any of its values, but always has its flag.
 */
type PublishedDatabase = {
  published: {
    // Not Record<string, never>: that has every name, and turns each view's rows into never.
    Tables: Record<never, never>;
    Views: {
      currently_reading: { Row: CurrentlyReadingRow; Relationships: [] };
      finished_books: { Row: FinishedBookRow; Relationships: [] };
      want_to_read: { Row: WantToReadRow; Relationships: [] };
      daily_steps: { Row: PublishedStepsDay; Relationships: [] };
      workouts: { Row: WorkoutRow; Relationships: [] };
      // The API works these links out from the foreign keys of the tables underneath.
      workout_exercises: {
        Row: ExerciseRow;
        Relationships: [
          {
            foreignKeyName: "fitness_exercises_fitness_activity_id_fkey";
            columns: ["workout_id"];
            isOneToOne: false;
            referencedRelation: "workouts";
            referencedColumns: ["id"];
          },
        ];
      };
      workout_sets: {
        Row: SetRow;
        Relationships: [
          {
            foreignKeyName: "fitness_sets_fitness_exercise_id_fkey";
            columns: ["exercise_id"];
            isOneToOne: false;
            referencedRelation: "workout_exercises";
            referencedColumns: ["id"];
          },
        ];
      };
      daily_calories: {
        Row: {
          day: string;
          calories_eaten_kcal: number | null;
          calories_expended_kcal: number | null;
          calorie_goal_kcal: number | null;
          untracked_food_day: boolean;
          protein_eaten_g: number | null;
          carbohydrates_eaten_g: number | null;
          fat_eaten_g: number | null;
        };
        Relationships: [];
      };
      daily_github: { Row: PublishedGithubRow; Relationships: [] };
      daily_health: {
        Row: {
          day: string;
          weight_kg: number | null;
          total_sleep_seconds: number | null;
          resting_heart_rate_bpm: number | null;
          vo2_max: number | null;
        };
        Relationships: [];
      };
      runs: { Row: PublishedRunRow; Relationships: [] };
      run_laps: { Row: PublishedLapRow; Relationships: [] };
    };
    Functions: Record<string, never>;
  };
};

/**
 * A Supabase client that is always `anon` and defaults to the `published` schema. It
 * reads no cookies, so what it returns cannot depend on who is asking.
 */
export function createPublishedClient() {
  const { url, publishableKey } = supabasePublicConfig();

  return createClient<PublishedDatabase, "published">(url, publishableKey, {
    db: { schema: "published" },
    global: { fetch: createSupabaseFetch(publishableKey) },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
