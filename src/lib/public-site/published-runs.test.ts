import { describe, expect, it } from "vitest";

import { garminActivityHeader } from "@/lib/health/garmin-activity";

import { PUBLISHED_RUN_COLUMNS, type PublishedRunRow, toPublishedRun } from "./published-runs";

const ROW: PublishedRunRow = {
  id: "0d6c4d0e-8a43-4f8e-9d0a-2f1a8c3f4b77",
  activity_type: "trail_running",
  local_day: "2026-07-15",
  started_at: "2026-07-14T23:30:00Z",
  duration_seconds: 1_800,
  moving_duration_seconds: 1_740,
  elapsed_duration_seconds: 1_860,
  distance_meters: 5_000,
  calories_kcal: 340,
  average_heart_rate_bpm: 152,
  maximum_heart_rate_bpm: 178,
  elevation_gain_meters: 42,
  elevation_loss_meters: 40,
  average_speed_mps: 2.78,
  maximum_speed_mps: 4.1,
  average_cadence_spm: 165,
  maximum_cadence_spm: 181,
  average_power_watts: null,
  maximum_power_watts: null,
  normalized_power_watts: null,
  aerobic_training_effect: 3.2,
  anaerobic_training_effect: 0.5,
  temperature_c: 0,
  apparent_temperature_c: -2,
  relative_humidity_percent: 80,
  wind_speed_mph: 7,
  precipitation_mm: 0,
};

describe("toPublishedRun", () => {
  it("titles a run by its type, because Garmin's name for it holds the town", () => {
    const header = garminActivityHeader(toPublishedRun(ROW, []));
    expect(header.title).toBe("Trail running");
    // Started at 00:30 in London, on the day after its UTC date.
    expect(header.localDay).toBe("2026-07-15");
    expect(header.startTime).toBe("00:30");
  });

  it("keeps the weather of a run at 0°C, and gives none to a run without any", () => {
    expect(toPublishedRun(ROW, []).weather).toMatchObject({ temperatureC: 0, windSpeedMph: 7 });
    const indoor = {
      ...ROW,
      temperature_c: null,
      apparent_temperature_c: null,
      relative_humidity_percent: null,
      wind_speed_mph: null,
      precipitation_mm: null,
    };
    expect(toPublishedRun(indoor, []).weather).toBeNull();
  });
});

describe("PUBLISHED_RUN_COLUMNS", () => {
  it("asks for exactly the columns a published run has", () => {
    expect(PUBLISHED_RUN_COLUMNS.split(", ").sort()).toEqual(Object.keys(ROW).sort());
  });
});
