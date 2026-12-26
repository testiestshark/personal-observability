import { createServerFn } from "@tanstack/react-start";

import { activityIdSchema } from "@/lib/health/health.functions";

import {
  PUBLISHED_RUN_COLUMNS,
  PUBLISHED_RUNS_LIMIT,
  type PublishedRunResult,
  type PublishedRunSummary,
  toPublishedRun,
} from "./published-runs";

/**
 * The owner's runs, newest first, as anyone may see them. Null when the read fails: the
 * page then says so rather than failing.
 */
export const getPublishedRuns = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublishedRunSummary[] | null> => {
    const { createPublishedClient } = await import("./published-client.server");
    const { data, error } = await createPublishedClient()
      .from("runs")
      .select("id, activity_type, local_day, started_at, duration_seconds, distance_meters")
      .order("started_at", { ascending: false })
      .limit(PUBLISHED_RUNS_LIMIT);

    if (error) {
      console.error("Could not load published runs:", error.message);
      return null;
    }
    return data.map((row) => ({
      id: row.id,
      type: row.activity_type,
      localDay: row.local_day,
      startedAt: row.started_at,
      durationSeconds: row.duration_seconds,
      distanceMeters: row.distance_meters,
    }));
  },
);

/** One published run with its laps and run weather. */
export const getPublishedRun = createServerFn({ method: "GET" })
  .validator((data: { id: string }) => ({ id: activityIdSchema.parse(data.id) }))
  .handler(async ({ data: { id } }): Promise<PublishedRunResult> => {
    const { createPublishedClient } = await import("./published-client.server");
    const published = createPublishedClient();
    const [run, laps] = await Promise.all([
      published.from("runs").select(PUBLISHED_RUN_COLUMNS).eq("id", id).maybeSingle(),
      published
        .from("run_laps")
        .select(
          "run_id, position, distance_meters, duration_seconds, average_heart_rate_bpm, elevation_gain_meters, elevation_loss_meters",
        )
        .eq("run_id", id)
        .order("position", { ascending: true }),
    ]);

    if (run.error) {
      console.error("Could not load a published run:", run.error.message);
      return { status: "unavailable" };
    }
    if (!run.data) return { status: "missing" };
    // The run is still worth showing without its splits, and the page says they are missing.
    if (laps.error) console.error("Could not load a published run's laps:", laps.error.message);
    return {
      status: "found",
      run: toPublishedRun(run.data, laps.data ?? []),
      lapsLoaded: !laps.error,
    };
  });
