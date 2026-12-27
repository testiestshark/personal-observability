import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { eatenOnDay, type Macros } from "@/lib/nutrition/calories-eaten";

import {
  RUN_WEATHER_COLUMNS,
  type ShownRunWeather,
  toRunWeather,
  withRunWeather,
  type WeatherDatabase,
} from "./run-weather";

export const activityIdSchema = z.string().uuid();

const daySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-([12]\d|3[01]|0[1-9])$/);

/** One day from Garmin, with what was eaten from the phone once it delivers. */
export type DailyHealth = {
  day: string;
  steps: number | null;
  activeCaloriesKcal: number | null;
  totalCaloriesKcal: number | null;
  caloriesEatenKcal: number | null;
  /** Null before the switch-over day, and on a day the phone missed. */
  macros: Macros | null;
  calorieGoalKcal: number | null;
  sleepStartAt: string | null;
  sleepEndAt: string | null;
  totalSleepSeconds: number | null;
  restingHeartRateBpm: number | null;
  vo2Max: number | null;
  sourceSyncedAt: string | null;
  /** When Garmin's row was stored; null when only the phone has the day. */
  syncedAt: string | null;
};

export type FitnessActivity = {
  id: string;
  source: "garmin" | "hevy";
  name: string | null;
  type: string;
  startedAt: string;
  durationSeconds: number | null;
  distanceMeters: number | null;
  caloriesKcal: number | null;
  averageHeartRateBpm: number | null;
  totalSets: number | null;
  totalReps: number | null;
  /** Set by the day's list for a Garmin run with weather; absent otherwise. */
  weather?: ShownRunWeather | null;
};

/** One set of an exercise. Hevy stores weights in kilograms and distances in metres. */
export type FitnessSet = {
  id: string;
  position: number;
  type: string;
  weightKg: number | null;
  reps: number | null;
  rpe: number | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
  customMetric: number | null;
};

/** One exercise within a workout, with its sets nested. */
export type FitnessExercise = {
  id: string;
  position: number;
  title: string | null;
  notes: string | null;
  supersetId: number | null;
  sets: FitnessSet[];
};

/**
 * A Hevy activity for its detail page: the day-view fields plus what the header
 * needs, and its exercises (ordered by position) with their sets nested.
 */
export type HevyActivityDetail = FitnessActivity & {
  source: "hevy";
  localDay: string;
  activeSets: number | null;
  totalVolumeKg: number | null;
  exercises: FitnessExercise[];
};

/**
 * One lap of a Garmin activity: with the watch's auto-lap at 1 km, one km. Pace
 * is not stored; it is worked out from time and distance. There are no
 * coordinates, by design (the route map is a recorded non-goal).
 */
export type GarminLap = {
  /** Zero-based place in the activity; the lookup returns laps in this order. */
  position: number;
  distanceMeters: number | null;
  durationSeconds: number;
  averageHeartRateBpm: number | null;
  elevationGainMeters: number | null;
  elevationLossMeters: number | null;
};

/**
 * A Garmin activity for its detail page. It has no exercises: the lookup does
 * not fetch them. Beyond the day-view fields it carries the secondary metrics
 * the worker stores; each is null when Garmin did not report it, which is not
 * the same as 0. `laps` is empty for an activity with none stored (a ride, or
 * a run from before splits were synced).
 */
export type GarminActivityDetail = FitnessActivity & {
  source: "garmin";
  localDay: string;
  movingDurationSeconds: number | null;
  elapsedDurationSeconds: number | null;
  maximumHeartRateBpm: number | null;
  elevationGainMeters: number | null;
  elevationLossMeters: number | null;
  averageSpeedMps: number | null;
  maximumSpeedMps: number | null;
  averageCadenceSpm: number | null;
  maximumCadenceSpm: number | null;
  averagePowerWatts: number | null;
  maximumPowerWatts: number | null;
  normalizedPowerWatts: number | null;
  aerobicTrainingEffect: number | null;
  anaerobicTrainingEffect: number | null;
  laps: GarminLap[];
  /** The weather for the hour the run started in; null for an indoor run, or one the archive does not cover yet. */
  weather: ShownRunWeather | null;
};

/** One activity for its detail page; `source` says which shape it is. */
export type FitnessActivityDetail = HevyActivityDetail | GarminActivityDetail;

type FitnessActivityRow = {
  id: string;
  source: string;
  activity_name: string | null;
  activity_type: string;
  started_at: string;
  duration_seconds: number | null;
  distance_meters: number | null;
  calories_kcal: number | null;
  average_heart_rate_bpm: number | null;
  total_sets: number | null;
  total_reps: number | null;
};

/** The day-view fields of a `fitness_activities` row; the detail query adds its own on top. */
function toFitnessActivity(row: FitnessActivityRow): FitnessActivity {
  return {
    id: row.id,
    // `fitness_activities_source_known` limits the column to these two values.
    source: row.source as FitnessActivity["source"],
    name: row.activity_name,
    type: row.activity_type,
    startedAt: row.started_at,
    durationSeconds: row.duration_seconds,
    distanceMeters: row.distance_meters,
    caloriesKcal: row.calories_kcal,
    averageHeartRateBpm: row.average_heart_rate_bpm,
    totalSets: row.total_sets,
    totalReps: row.total_reps,
  };
}

export const getDailyHealth = createServerFn({ method: "GET" })
  .validator((data: { day: string }) => ({ day: daySchema.parse(data.day) }))
  .handler(async ({ data }): Promise<DailyHealth | null> => {
    const { requireUser } = await import("@/lib/auth/require-user.server");
    const { supabase, userId } = await requireUser();
    const [garmin, phone, firstDelivered] = await Promise.all([
      supabase
        .from("daily_health_metrics")
        .select(
          "steps, active_calories_kcal, total_calories_kcal, consumed_calories_kcal, calorie_goal_kcal, sleep_start_at, sleep_end_at, total_sleep_seconds, resting_heart_rate_bpm, vo2_max, source_synced_at, synced_at",
        )
        .eq("user_id", userId)
        .eq("day", data.day)
        .eq("source", "garmin")
        .maybeSingle(),
      supabase
        .from("daily_nutrition")
        .select("calories_kcal, protein_g, carbohydrates_g, fat_g")
        .eq("user_id", userId)
        .eq("day", data.day)
        .maybeSingle(),
      supabase
        .from("daily_nutrition")
        .select("day")
        .eq("user_id", userId)
        .order("day", { ascending: true })
        .limit(1)
        .maybeSingle(),
    ]);

    // A failed nutrition read fails the day: without it, Garmin's figure could show as if
    // the phone had never delivered.
    const error = garmin.error ?? phone.error ?? firstDelivered.error;
    if (error) throw new Error(error.message);
    const row = garmin.data;
    if (!row && !phone.data) return null;

    return {
      day: data.day,
      steps: row?.steps ?? null,
      activeCaloriesKcal: row?.active_calories_kcal ?? null,
      totalCaloriesKcal: row?.total_calories_kcal ?? null,
      ...eatenOnDay({
        day: data.day,
        switchOverDay: firstDelivered.data?.day ?? null,
        phone: phone.data && {
          caloriesKcal: phone.data.calories_kcal,
          proteinG: phone.data.protein_g,
          carbohydratesG: phone.data.carbohydrates_g,
          fatG: phone.data.fat_g,
        },
        garminCaloriesKcal: row?.consumed_calories_kcal ?? null,
      }),
      calorieGoalKcal: row?.calorie_goal_kcal ?? null,
      sleepStartAt: row?.sleep_start_at ?? null,
      sleepEndAt: row?.sleep_end_at ?? null,
      totalSleepSeconds: row?.total_sleep_seconds ?? null,
      restingHeartRateBpm: row?.resting_heart_rate_bpm ?? null,
      vo2Max: row?.vo2_max ?? null,
      sourceSyncedAt: row?.source_synced_at ?? null,
      syncedAt: row?.synced_at ?? null,
    };
  });

export const getFitnessActivitiesForDay = createServerFn({ method: "GET" })
  .validator((data: { day: string }) => ({ day: daySchema.parse(data.day) }))
  .handler(async ({ data }): Promise<FitnessActivity[]> => {
    const { requireUser } = await import("@/lib/auth/require-user.server");
    const { supabase, userId } = await requireUser();
    const { data: rows, error } = await supabase
      .from("fitness_activities")
      .select(
        "id, source, activity_name, activity_type, started_at, duration_seconds, distance_meters, calories_kcal, average_heart_rate_bpm, total_sets, total_reps",
      )
      .eq("user_id", userId)
      .eq("local_day", data.day)
      .order("started_at", { ascending: false });

    if (error) throw new Error(error.message);
    const activities = (rows ?? []).map(toFitnessActivity);

    // Weather is an extra on the card, like the detail page's: a failed read
    // leaves the list as it was. Only Garmin rows can have any.
    const garminIds = activities.filter((a) => a.source === "garmin").map((a) => a.id);
    if (garminIds.length === 0) return activities;
    const weatherDb = supabase as unknown as SupabaseClient<WeatherDatabase, "weather">;
    const { data: weatherRows, error: weatherError } = await weatherDb
      .schema("weather")
      .from("run_weather")
      .select(`fitness_activity_id, ${RUN_WEATHER_COLUMNS}`)
      .eq("user_id", userId)
      .in("fitness_activity_id", garminIds);
    if (weatherError) {
      console.error("Could not load weather for day", data.day, weatherError.message);
      return activities;
    }
    return withRunWeather(activities, weatherRows ?? []);
  });

/**
 * One activity for its detail page, shaped by source: a Hevy row also loads its
 * exercises and sets, a Garmin row its laps. One query reads the row's own
 * columns, the Garmin metrics included (they sit on the same row, so a second
 * round trip would buy nothing); each source pays for its own child query only.
 */
export const getFitnessActivity = createServerFn({ method: "GET" })
  .validator((data: { id: string }) => ({ id: activityIdSchema.parse(data.id) }))
  .handler(async ({ data }): Promise<FitnessActivityDetail | null> => {
    const { requireUser } = await import("@/lib/auth/require-user.server");
    const { supabase, userId } = await requireUser();
    const { data: row, error } = await supabase
      .from("fitness_activities")
      .select(
        `id, source, activity_name, activity_type, local_day, started_at, duration_seconds, distance_meters, calories_kcal, average_heart_rate_bpm, total_sets, active_sets, total_reps, total_volume_kg,
        moving_duration_seconds, elapsed_duration_seconds, maximum_heart_rate_bpm, elevation_gain_meters, elevation_loss_meters, average_speed_mps, maximum_speed_mps, average_cadence_spm, maximum_cadence_spm, average_power_watts, maximum_power_watts, normalized_power_watts, aerobic_training_effect, anaerobic_training_effect`,
      )
      .eq("user_id", userId)
      .eq("id", data.id)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!row) return null;

    const activity = toFitnessActivity(row);
    if (activity.source === "garmin") {
      const { data: laps, error: lapsError } = await supabase
        .from("fitness_activity_laps")
        .select(
          "position, distance_meters, duration_seconds, average_heart_rate_bpm, elevation_gain_meters, elevation_loss_meters",
        )
        .eq("user_id", userId)
        .eq("fitness_activity_id", data.id)
        .order("position", { ascending: true });

      // Splits are an extra on the page, not the page: a laps query that fails
      // (the table not deployed to this database yet, say) leaves the activity
      // readable without them rather than turning it into an error page.
      if (lapsError) console.error("Could not load laps for activity", data.id, lapsError.message);

      // Weather lives in its own schema, and is the same kind of extra as the
      // laps: a schema not yet exposed on this database leaves the page as it was.
      const weatherDb = supabase as unknown as SupabaseClient<WeatherDatabase, "weather">;
      const { data: weatherRow, error: weatherError } = await weatherDb
        .schema("weather")
        .from("run_weather")
        .select(RUN_WEATHER_COLUMNS)
        .eq("user_id", userId)
        .eq("fitness_activity_id", data.id)
        .maybeSingle();
      if (weatherError) {
        console.error("Could not load weather for activity", data.id, weatherError.message);
      }

      return {
        ...activity,
        source: "garmin",
        localDay: row.local_day,
        movingDurationSeconds: row.moving_duration_seconds,
        elapsedDurationSeconds: row.elapsed_duration_seconds,
        maximumHeartRateBpm: row.maximum_heart_rate_bpm,
        elevationGainMeters: row.elevation_gain_meters,
        elevationLossMeters: row.elevation_loss_meters,
        averageSpeedMps: row.average_speed_mps,
        maximumSpeedMps: row.maximum_speed_mps,
        averageCadenceSpm: row.average_cadence_spm,
        maximumCadenceSpm: row.maximum_cadence_spm,
        averagePowerWatts: row.average_power_watts,
        maximumPowerWatts: row.maximum_power_watts,
        normalizedPowerWatts: row.normalized_power_watts,
        aerobicTrainingEffect: row.aerobic_training_effect,
        anaerobicTrainingEffect: row.anaerobic_training_effect,
        laps: (laps ?? []).map((lap) => ({
          position: lap.position,
          distanceMeters: lap.distance_meters,
          durationSeconds: lap.duration_seconds,
          averageHeartRateBpm: lap.average_heart_rate_bpm,
          elevationGainMeters: lap.elevation_gain_meters,
          elevationLossMeters: lap.elevation_loss_meters,
        })),
        weather: weatherRow ? toRunWeather(weatherRow) : null,
      };
    }

    const { data: exercises, error: exercisesError } = await supabase
      .from("fitness_exercises")
      .select(
        `id, position, title, notes, superset_id,
        fitness_sets (id, position, type, weight_kg, reps, rpe, distance_meters, duration_seconds, custom_metric)`,
      )
      .eq("user_id", userId)
      .eq("fitness_activity_id", data.id)
      .order("position", { ascending: true })
      .order("position", { referencedTable: "fitness_sets", ascending: true });

    if (exercisesError) throw new Error(exercisesError.message);

    return {
      ...activity,
      source: "hevy",
      localDay: row.local_day,
      activeSets: row.active_sets,
      totalVolumeKg: row.total_volume_kg,
      exercises: (exercises ?? []).map((exercise) => ({
        id: exercise.id,
        position: exercise.position,
        title: exercise.title,
        notes: exercise.notes,
        supersetId: exercise.superset_id,
        sets: exercise.fitness_sets.map((set) => ({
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
  });

/** The newest day with Garmin data, or null. Not proof of a sync: a Failed run can store days too. */
export const getLatestGarminDay = createServerFn({ method: "GET" }).handler(
  async (): Promise<string | null> => {
    const { requireUser } = await import("@/lib/auth/require-user.server");
    const { supabase, userId } = await requireUser();
    const { data: row, error } = await supabase
      .from("daily_health_metrics")
      .select("day")
      .eq("user_id", userId)
      .eq("source", "garmin")
      .order("day", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return row?.day ?? null;
  },
);

/** When a source's latest Worker run succeeded, or null if it has never recorded one. */
export const getWorkerRun = createServerFn({ method: "GET" })
  .inputValidator(z.object({ source: z.enum(["garmin", "hevy", "github", "goodreads"]) }).parse)
  .handler(async ({ data }): Promise<string | null> => {
    const { requireUser } = await import("@/lib/auth/require-user.server");
    const { supabase, userId } = await requireUser();
    const { data: row, error } = await supabase
      .from("sync_runs")
      .select("last_succeeded_at")
      .eq("user_id", userId)
      .eq("source", data.source)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return row?.last_succeeded_at ?? null;
  });
