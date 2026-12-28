// The facts behind the three local-only redesigns at /v. Everything here is pure: it
// takes the rows the published views gave and a moment to call "now", and returns what a
// page says. Nothing reads a clock, so any day can be replayed.

export type Run = {
  id: string;
  day: string;
  startedAt: string;
  distanceM: number;
  durationS: number;
  heartRate: number | null;
  temperatureC: number | null;
  /** The fastest 5 km inside this run, from its kilometre laps, or null if it had none. */
  best5kS: number | null;
};

export type Workout = {
  id: string;
  day: string;
  startedAt: string;
  name: string;
  durationS: number | null;
  sets: number | null;
  volumeKg: number | null;
};

export type HealthDay = {
  day: string;
  weightKg: number | null;
  sleepS: number | null;
  restingHr: number | null;
  vo2Max: number | null;
};

export type GithubDay = { day: string; own: number; work: number };
export type Book = { title: string; author: string };
export type FinishedBook = Book & { on: string | null };

export type SiteData = {
  /** The moment the page is written for, as an ISO instant. */
  now: string;
  runs: Run[];
  workouts: Workout[];
  health: HealthDay[];
  steps: { day: string; steps: number }[];
  github: GithubDay[];
  finished: FinishedBook[];
  reading: Book[];
  wantToRead: number;
  /** Row counts that no page draws one by one, for the flow diagram. */
  counts: { laps: number; exercises: number; sets: number };
};

export const EMPTY_SITE_DATA: Omit<SiteData, "now"> = {
  runs: [],
  workouts: [],
  health: [],
  steps: [],
  github: [],
  finished: [],
  reading: [],
  wantToRead: 0,
  counts: { laps: 0, exercises: 0, sets: 0 },
};

// ---------------------------------------------------------------- days and clocks

const LONDON = "Europe/London";
const DAY_MS = 86_400_000;

const londonParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: LONDON,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function parts(instant: Date): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of londonParts.formatToParts(instant)) out[part.type] = part.value;
  return out;
}

/** The Europe/London calendar date of an instant, as YYYY-MM-DD. */
export function londonDay(instant: Date | string): string {
  const p = parts(new Date(instant));
  return `${p["year"]}-${p["month"]}-${p["day"]}`;
}

export function londonHour(instant: Date | string): number {
  return Number(parts(new Date(instant))["hour"]);
}

/** "7:04am" */
export function londonClock(instant: Date | string): string {
  const p = parts(new Date(instant));
  const hour = Number(p["hour"]);
  return `${hour % 12 === 0 ? 12 : hour % 12}:${p["minute"]}${hour < 12 ? "am" : "pm"}`;
}

/**
 * A London wall-clock time such as "2026-12-19T18:00" as an instant, or null if it is not
 * one. Used only by the dev `?at=` switch, so the hour around a clock change is not handled.
 */
export function parseLondonTime(text: string | undefined): Date | null {
  if (!text || !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(text)) return null;
  const naive = new Date(`${text.length === 10 ? `${text}T12:00` : text}:00Z`);
  if (Number.isNaN(naive.getTime())) return null;
  const p = parts(naive);
  const shown = Date.UTC(
    Number(p["year"]),
    Number(p["month"]) - 1,
    Number(p["day"]),
    Number(p["hour"]),
    Number(p["minute"]),
  );
  return new Date(naive.getTime() - (shown - naive.getTime()));
}

function dayToUtc(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

export function addDays(day: string, n: number): string {
  return new Date(dayToUtc(day) + n * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((dayToUtc(to) - dayToUtc(from)) / DAY_MS);
}

/** 1 for Monday to 7 for Sunday. */
export function isoWeekday(day: string): number {
  return new Date(dayToUtc(day)).getUTCDay() || 7;
}

export function weekStart(day: string): string {
  return addDays(day, 1 - isoWeekday(day));
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function weekdayName(day: string): string {
  return WEEKDAYS[isoWeekday(day) - 1]!;
}

/** "19 December", with the year when asked. */
export function longDate(day: string, withYear = false): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return `${d} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ""}`;
}

export function shortDate(day: string, withYear = false): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return `${d} ${MONTHS[m - 1]!.slice(0, 3)}${withYear ? ` ${y}` : ""}`;
}

export function monthName(month: number, short = false): string {
  const name = MONTHS[month - 1]!;
  return short ? name.slice(0, 3) : name;
}

// ---------------------------------------------------------------- formatting

/** 1253 → "20:53"; 5321 → "1:28:41". */
export function clockTime(seconds: number): string {
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** Seconds per kilometre as "5:23". */
export function pace(run: { distanceM: number; durationS: number }): string {
  return clockTime(run.durationS / (run.distanceM / 1000));
}

export function km(meters: number, digits = 1): string {
  return (meters / 1000).toFixed(digits);
}

/** 30720 → "8h 32m". */
export function hoursMinutes(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

export function thousands(n: number): string {
  return Math.round(n).toLocaleString("en-GB");
}

/** "Pax: War and Peace in Rome's Golden Age" → "Pax". Subtitles are for bookshops. */
export function shortTitle(title: string): string {
  const cut = title.split(/[:(―]/)[0]!.trim();
  return cut.length >= 3 ? cut : title;
}

// ---------------------------------------------------------------- the record as of a moment

/** The data as it stood at `now`: nothing later, so a past day can be replayed. */
export function asOf(data: SiteData): SiteData {
  const today = londonDay(data.now);
  const nowMs = Date.parse(data.now);
  return {
    ...data,
    runs: data.runs.filter((r) => Date.parse(r.startedAt) <= nowMs),
    workouts: data.workouts.filter((w) => Date.parse(w.startedAt) <= nowMs),
    health: data.health.filter((h) => h.day <= today),
    steps: data.steps.filter((s) => s.day <= today),
    github: data.github.filter((g) => g.day <= today),
    finished: data.finished.filter((b) => b.on === null || b.on <= today),
  };
}

/** The newest Local day anything was recorded on, or null with no data at all. */
export function newestDay(data: SiteData): string | null {
  const days = [
    data.runs.at(-1)?.day,
    data.workouts.at(-1)?.day,
    data.health.at(-1)?.day,
    data.steps.at(-1)?.day,
    data.github.at(-1)?.day,
  ].filter((d): d is string => !!d);
  return days.length ? days.reduce((a, b) => (a > b ? a : b)) : null;
}

// ---------------------------------------------------------------- 5 km

export type FiveKEffort = { day: string; seconds: number; record: boolean };

/** Every 5 km effort faster than 30:00, oldest first, flagged when it was a best so far. */
export function fiveKEfforts(runs: Run[]): FiveKEffort[] {
  let best = Infinity;
  const efforts: FiveKEffort[] = [];
  for (const run of runs) {
    if (run.best5kS === null || run.best5kS > 1800) continue;
    const record = run.best5kS < best;
    if (record) best = run.best5kS;
    efforts.push({ day: run.day, seconds: run.best5kS, record });
  }
  return efforts;
}

export function fiveKBest(runs: Run[]): FiveKEffort | null {
  return (
    fiveKEfforts(runs)
      .filter((e) => e.record)
      .at(-1) ?? null
  );
}

export const FIVE_K_TARGET_S = 20 * 60;
export const LIFTS_PER_WEEK = 4;
export const RUNS_PER_WEEK = 2;

// ---------------------------------------------------------------- weeks and months

export type Week = {
  start: string;
  lifts: number;
  runs: number;
  runKm: number;
  own: number;
  work: number;
};

/** The last `count` Monday-to-Sunday weeks, oldest first, ending with the current one. */
export function recentWeeks(data: SiteData, count: number): Week[] {
  const current = weekStart(londonDay(data.now));
  const weeks = new Map<string, Week>();
  for (let i = count - 1; i >= 0; i--) {
    const start = addDays(current, -7 * i);
    weeks.set(start, { start, lifts: 0, runs: 0, runKm: 0, own: 0, work: 0 });
  }
  for (const w of data.workouts) {
    const week = weeks.get(weekStart(w.day));
    if (week) week.lifts += 1;
  }
  for (const r of data.runs) {
    const week = weeks.get(weekStart(r.day));
    if (week) {
      week.runs += 1;
      week.runKm += r.distanceM / 1000;
    }
  }
  for (const g of data.github) {
    const week = weeks.get(weekStart(g.day));
    if (week) {
      week.own += g.own;
      week.work += g.work;
    }
  }
  return [...weeks.values()];
}

export type Month = {
  month: string; // YYYY-MM
  lifts: number;
  runKm: number;
  weightKg: number | null;
};

/** Every month from the first record to now, oldest first, gaps included as zeroes. */
export function months(data: SiteData): Month[] {
  const first = [data.health[0]?.day, data.workouts[0]?.day, data.runs[0]?.day]
    .filter((d): d is string => !!d)
    .sort()[0];
  if (!first) return [];
  const last = londonDay(data.now).slice(0, 7);
  const out = new Map<string, Month & { sum: number; n: number }>();
  let [y, m] = first.split("-").map(Number) as [number, number];
  for (;;) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    out.set(key, { month: key, lifts: 0, runKm: 0, weightKg: null, sum: 0, n: 0 });
    if (key >= last) break;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  for (const w of data.workouts) {
    const row = out.get(w.day.slice(0, 7));
    if (row) row.lifts += 1;
  }
  for (const r of data.runs) {
    const row = out.get(r.day.slice(0, 7));
    if (row) row.runKm += r.distanceM / 1000;
  }
  for (const h of data.health) {
    const row = out.get(h.day.slice(0, 7));
    if (row && h.weightKg !== null) {
      row.sum += h.weightKg;
      row.n += 1;
    }
  }
  return [...out.values()].map(({ sum, n, ...row }) => ({
    ...row,
    weightKg: n ? sum / n : null,
  }));
}

export function booksByYear(finished: FinishedBook[]): { year: string; count: number }[] {
  const years = new Map<string, number>();
  for (const book of finished) {
    if (!book.on) continue;
    const year = book.on.slice(0, 4);
    years.set(year, (years.get(year) ?? 0) + 1);
  }
  return [...years.entries()].sort().map(([year, count]) => ({ year, count }));
}

/** The last reading of a series and the first day of the unbroken run of that value. */
export function plateau(
  rows: { day: string; value: number | null }[],
): { value: number; since: string; until: string } | null {
  const known = rows.filter((r): r is { day: string; value: number } => r.value !== null);
  const last = known.at(-1);
  if (!last) return null;
  let since = last.day;
  for (let i = known.length - 1; i >= 0; i--) {
    if (Math.round(known[i]!.value) !== Math.round(last.value)) break;
    since = known[i]!.day;
  }
  return { value: Math.round(last.value), since, until: last.day };
}

export function average(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

/** How often, over the last `weeks` weeks, this weekday had a lift and had a run. */
export function weekdayHabit(
  data: SiteData,
  weekday: number,
  weeks = 12,
): { lift: number; run: number } {
  const today = londonDay(data.now);
  const began = [data.workouts[0]?.day, data.runs[0]?.day]
    .filter((d): d is string => !!d)
    .sort()[0];
  if (!began) return { lift: 0, run: 0 };
  let lift = 0;
  let run = 0;
  let seen = 0;
  for (let back = 1; back <= weeks * 7; back++) {
    const day = addDays(today, -back);
    // A short record is judged on the weeks it has, not on empty ones before it began.
    if (day < began) break;
    if (isoWeekday(day) !== weekday) continue;
    seen += 1;
    if (data.workouts.some((w) => w.day === day)) lift += 1;
    if (data.runs.some((r) => r.day === day)) run += 1;
  }
  return seen ? { lift: lift / seen, run: run / seen } : { lift: 0, run: 0 };
}
