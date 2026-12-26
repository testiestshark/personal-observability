import type { GarminActivityDetail, GarminLap } from "@/lib/health/health.functions";
import type { ShownRunWeather } from "@/lib/health/run-weather";

/** A row of `published.runs`. The weather columns are all null for a run with none. */
export type PublishedRunRow = {
  id: string;
  activity_type: string;
  local_day: string;
  started_at: string;
  duration_seconds: number | null;
  moving_duration_seconds: number | null;
  elapsed_duration_seconds: number | null;
  distance_meters: number | null;
  calories_kcal: number | null;
  average_heart_rate_bpm: number | null;
  maximum_heart_rate_bpm: number | null;
  elevation_gain_meters: number | null;
  elevation_loss_meters: number | null;
  maximum_speed_mps: number | null;
  average_cadence_spm: number | null;
  maximum_cadence_spm: number | null;
  average_power_watts: number | null;
  maximum_power_watts: number | null;
  normalized_power_watts: number | null;
  aerobic_training_effect: number | null;
  anaerobic_training_effect: number | null;
  temperature_c: number | null;
  relative_humidity_percent: number | null;
  wind_speed_mph: number | null;
  precipitation_mm: number | null;
};

/** A row of `published.run_laps`. */
export type PublishedLapRow = {
  run_id: string;
  position: number;
  distance_meters: number | null;
  duration_seconds: number;
  average_heart_rate_bpm: number | null;
  elevation_gain_meters: number | null;
  elevation_loss_meters: number | null;
};

export const PUBLISHED_RUN_COLUMNS =
  "id, activity_type, local_day, started_at, duration_seconds, moving_duration_seconds, elapsed_duration_seconds, distance_meters, calories_kcal, average_heart_rate_bpm, maximum_heart_rate_bpm, elevation_gain_meters, elevation_loss_meters, maximum_speed_mps, average_cadence_spm, maximum_cadence_spm, average_power_watts, maximum_power_watts, normalized_power_watts, aerobic_training_effect, anaerobic_training_effect, temperature_c, relative_humidity_percent, wind_speed_mph, precipitation_mm";

/**
 * What a private Garmin activity has and a published run does not. The name is missing
 * because Garmin puts the town in it, so a published run is titled by its type.
 */
const NOT_PUBLISHED = {
  name: null,
  averageSpeedMps: null,
  totalSets: null,
  totalReps: null,
  trainingLoad: null,
  trainingEffectLabel: null,
};

function weatherOf(row: PublishedRunRow): ShownRunWeather | null {
  const { temperature_c, relative_humidity_percent, wind_speed_mph, precipitation_mm } = row;
  if (
    temperature_c === null ||
    relative_humidity_percent === null ||
    wind_speed_mph === null ||
    precipitation_mm === null
  )
    return null;
  return {
    temperatureC: temperature_c,
    relativeHumidityPercent: relative_humidity_percent,
    windSpeedMph: wind_speed_mph,
    precipitationMm: precipitation_mm,
  };
}

/** A published run in the shape the private pages use, so both are formatted the same way. */
export function toPublishedRun(row: PublishedRunRow, laps: PublishedLapRow[]): PublishedRun {
  return {
    ...NOT_PUBLISHED,
    id: row.id,
    source: "garmin",
    type: row.activity_type,
    localDay: row.local_day,
    startedAt: row.started_at,
    durationSeconds: row.duration_seconds,
    movingDurationSeconds: row.moving_duration_seconds,
    elapsedDurationSeconds: row.elapsed_duration_seconds,
    distanceMeters: row.distance_meters,
    caloriesKcal: row.calories_kcal,
    averageHeartRateBpm: row.average_heart_rate_bpm,
    maximumHeartRateBpm: row.maximum_heart_rate_bpm,
    elevationGainMeters: row.elevation_gain_meters,
    elevationLossMeters: row.elevation_loss_meters,
    maximumSpeedMps: row.maximum_speed_mps,
    averageCadenceSpm: row.average_cadence_spm,
    maximumCadenceSpm: row.maximum_cadence_spm,
    averagePowerWatts: row.average_power_watts,
    maximumPowerWatts: row.maximum_power_watts,
    normalizedPowerWatts: row.normalized_power_watts,
    aerobicTrainingEffect: row.aerobic_training_effect,
    anaerobicTrainingEffect: row.anaerobic_training_effect,
    laps: laps.map(toLap),
    weather: weatherOf(row),
  };
}

function toLap(row: PublishedLapRow): GarminLap {
  return {
    position: row.position,
    distanceMeters: row.distance_meters,
    durationSeconds: row.duration_seconds,
    averageHeartRateBpm: row.average_heart_rate_bpm,
    elevationGainMeters: row.elevation_gain_meters,
    elevationLossMeters: row.elevation_loss_meters,
  };
}

export type PublishedRun = GarminActivityDetail;

/** One line of the public run list. */
export type PublishedRunSummary = Pick<
  PublishedRun,
  "id" | "type" | "localDay" | "startedAt" | "durationSeconds" | "distanceMeters"
>;

/**
 * One run for its public page. `missing` covers a run that does not exist, is not
 * published, or is on an unpublished day: the page does not say which.
 */
export type PublishedRunResult =
  | { status: "found"; run: PublishedRun; lapsLoaded: boolean }
  | { status: "missing" }
  | { status: "unavailable" };

/** The most runs the list shows, newest first. The API returns no more than this at once. */
export const PUBLISHED_RUNS_LIMIT = 1000;
