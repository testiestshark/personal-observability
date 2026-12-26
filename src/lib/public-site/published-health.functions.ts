import { createServerFn } from "@tanstack/react-start";

import { PUBLISHED_HEALTH_DAYS, type PublishedHealthDay } from "./published-health";

/**
 * The owner's most recent weight and health readings, newest day first, as anyone may
 * see them. Null when the read fails: the page then says so rather than failing.
 */
export const getPublishedHealth = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublishedHealthDay[] | null> => {
    const { createPublishedClient } = await import("./published-client.server");
    const { data, error } = await createPublishedClient()
      .from("daily_health")
      .select("day, weight_kg, total_sleep_seconds, resting_heart_rate_bpm, vo2_max")
      .order("day", { ascending: false })
      .limit(PUBLISHED_HEALTH_DAYS);

    if (error) {
      console.error("Could not load published health readings:", error.message);
      return null;
    }
    return data.map((row) => ({
      day: row.day,
      weightKg: row.weight_kg,
      totalSleepSeconds: row.total_sleep_seconds,
      restingHeartRateBpm: row.resting_heart_rate_bpm,
      vo2Max: row.vo2_max,
    }));
  },
);
