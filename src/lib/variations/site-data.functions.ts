import { createServerFn } from "@tanstack/react-start";

import {
  EMPTY_SITE_DATA,
  parseLondonTime,
  type FinishedBook,
  type GithubDay,
  type Run,
  type SiteData,
} from "./site-data";

const PAGE = 1000;
const KEEP_FOR_MS = 60_000;

let kept: { at: number; data: Omit<SiteData, "now"> } | null = null;

type Lap = { run_id: string; position: number; distance_meters: number; duration_seconds: number };

/** The fastest five consecutive kilometre laps of each run, in seconds. */
function bestFiveKByRun(laps: Lap[]): Map<string, number> {
  const byRun = new Map<string, Lap[]>();
  for (const lap of laps) {
    const list = byRun.get(lap.run_id) ?? [];
    list.push(lap);
    byRun.set(lap.run_id, list);
  }
  const best = new Map<string, number>();
  for (const [runId, list] of byRun) {
    list.sort((a, b) => a.position - b.position);
    for (let i = 0; i + 5 <= list.length; i++) {
      const window = list.slice(i, i + 5);
      const distance = window.reduce((sum, lap) => sum + lap.distance_meters, 0);
      const seconds = window.reduce((sum, lap) => sum + lap.duration_seconds, 0);
      // A watch calls a kilometre 999.9 m as often as 1000.
      if (distance < 4990) continue;
      if (seconds < (best.get(runId) ?? Infinity)) best.set(runId, seconds);
    }
  }
  return best;
}

async function load(): Promise<Omit<SiteData, "now">> {
  const { createPublishedClient } = await import("@/lib/public-site/published-client.server");
  const published = createPublishedClient();

  /** Every row of a view: the API hands over at most a page at a time. */
  async function all<Row>(
    page: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: unknown }>,
  ): Promise<Row[]> {
    const rows: Row[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await page(from, from + PAGE - 1);
      if (error || !data) throw new Error("A published view could not be read.");
      rows.push(...data);
      if (data.length < PAGE) return rows;
    }
  }

  const [runs, laps, workouts, health, steps, github, finished, reading, want, exercises, sets] =
    await Promise.all([
      all((from, to) =>
        published
          .from("runs")
          .select(
            "id, local_day, started_at, distance_meters, duration_seconds, average_heart_rate_bpm, temperature_c",
          )
          .order("started_at")
          .range(from, to),
      ),
      all((from, to) =>
        published
          .from("run_laps")
          .select("run_id, position, distance_meters, duration_seconds")
          .order("run_id")
          .order("position")
          .range(from, to),
      ),
      all((from, to) =>
        published
          .from("workouts")
          .select("id, day, name, started_at, duration_seconds, active_sets, total_volume_kg")
          .order("started_at")
          .order("id")
          .range(from, to),
      ),
      all((from, to) =>
        published
          .from("daily_health")
          .select("day, weight_kg, total_sleep_seconds, resting_heart_rate_bpm, vo2_max")
          .order("day")
          .range(from, to),
      ),
      all((from, to) =>
        published.from("daily_steps").select("day, steps").order("day").range(from, to),
      ),
      all((from, to) =>
        published
          .from("daily_github")
          .select("day, detail, contributions")
          .order("day")
          .order("detail")
          .range(from, to),
      ),
      all((from, to) =>
        published
          .from("finished_books")
          .select("finished_on, title, author")
          .order("finished_on", { nullsFirst: true })
          .order("title")
          .range(from, to),
      ),
      all((from, to) =>
        published
          .from("currently_reading")
          .select("position, title, author")
          .order("position")
          .range(from, to),
      ),
      published.from("want_to_read").select("position", { count: "exact", head: true }),
      published.from("workout_exercises").select("id", { count: "exact", head: true }),
      published.from("workout_sets").select("id", { count: "exact", head: true }),
    ]);

  const best5k = bestFiveKByRun(laps as Lap[]);
  const githubDays = new Map<string, GithubDay>();
  for (const row of github) {
    const day = githubDays.get(row.day) ?? { day: row.day, own: 0, work: 0 };
    if (row.detail === "full") day.own += row.contributions;
    else day.work += row.contributions;
    githubDays.set(row.day, day);
  }

  return {
    runs: runs
      .filter((r) => r.distance_meters && r.duration_seconds)
      .map((r): Run => ({
        id: r.id,
        day: r.local_day,
        startedAt: r.started_at,
        distanceM: r.distance_meters as number,
        durationS: r.duration_seconds as number,
        heartRate: r.average_heart_rate_bpm,
        temperatureC: r.temperature_c,
        best5kS: best5k.get(r.id) ?? null,
      })),
    workouts: workouts.map((w) => ({
      id: w.id,
      day: w.day,
      startedAt: w.started_at,
      name: w.name ?? "",
      durationS: w.duration_seconds,
      sets: w.active_sets,
      volumeKg: w.total_volume_kg,
    })),
    health: health.map((h) => ({
      day: h.day,
      weightKg: h.weight_kg === null ? null : Number(h.weight_kg),
      sleepS: h.total_sleep_seconds,
      restingHr: h.resting_heart_rate_bpm,
      vo2Max: h.vo2_max,
    })),
    steps: steps.map((s) => ({ day: s.day, steps: s.steps })),
    github: [...githubDays.values()],
    finished: finished.map((b): FinishedBook => ({
      on: b.finished_on,
      title: b.title,
      author: b.author,
    })),
    reading: reading.map((b) => ({ title: b.title, author: b.author })),
    wantToRead: want.count ?? 0,
    counts: { laps: laps.length, exercises: exercises.count ?? 0, sets: sets.count ?? 0 },
  };
}

/**
 * Everything the redesign variations draw, read from the published views as `anon`, the
 * way the public site reads. Dev server only: a production build answers with nothing.
 * `at` replays a London wall-clock time; `empty` answers as if no source had ever synced.
 */
export const getSiteData = createServerFn({ method: "GET" })
  .validator((input: { at?: string | undefined; empty?: boolean | undefined } | undefined) => ({
    at: typeof input?.at === "string" ? input.at : undefined,
    empty: input?.empty === true,
  }))
  .handler(async ({ data: { at, empty } }): Promise<SiteData | null> => {
    if (!import.meta.env.DEV) return null;
    const now = (parseLondonTime(at) ?? new Date()).toISOString();
    if (empty) return { now, ...EMPTY_SITE_DATA };
    try {
      if (!kept || Date.now() - kept.at > KEEP_FOR_MS) {
        kept = { at: Date.now(), data: await load() };
      }
      return { now, ...kept.data };
    } catch (error) {
      console.error("Could not load the variations' data:", error);
      return { now, ...EMPTY_SITE_DATA };
    }
  });
