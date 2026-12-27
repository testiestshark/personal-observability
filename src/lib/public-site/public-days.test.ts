import { describe, expect, it } from "vitest";

import {
  average,
  barShares,
  dayFromSearch,
  dayParts,
  formatLongDay,
  formatShortDay,
  isEmptyDay,
  pickDay,
  PUBLIC_DAYS,
  publicLog,
  type PublicSources,
} from "./public-days";

const EMPTY: PublicSources = {
  steps: [],
  health: [],
  calories: [],
  github: [],
  runs: [],
  workouts: [],
  finishedBooks: [],
};

function run(id: string, localDay: string, startedAt: string) {
  return {
    id,
    type: "running",
    localDay,
    startedAt,
    durationSeconds: 1_800,
    distanceMeters: 5_000,
  };
}

describe("publicLog", () => {
  it("covers consecutive days back from the newest with data, keeping empty ones", () => {
    const { days } = publicLog({
      ...EMPTY,
      steps: [
        { day: "2026-03-01", steps: 9_000 },
        { day: "2026-02-27", steps: 0 },
      ],
    });

    expect(days).toHaveLength(PUBLIC_DAYS);
    // Across the end of February in a year that is not a leap year.
    expect(days.slice(0, 3).map(({ day }) => day)).toEqual([
      "2026-03-01",
      "2026-02-28",
      "2026-02-27",
    ]);
    expect(days[0]?.steps).toBe(9_000);
    // A day with nothing published has no steps, which is not a day of 0 steps.
    expect(days[1]?.steps).toBeNull();
    expect(days[2]?.steps).toBe(0);
  });

  it("starts from the newest day of any source, not only steps", () => {
    const { days } = publicLog({
      ...EMPTY,
      steps: [{ day: "2026-10-24", steps: 4_000 }],
      runs: [run("a", "2026-10-25", "2026-10-25T08:00:00Z")],
    });

    expect(days[0]?.day).toBe("2026-10-25");
    expect(days[0]?.runs.map(({ id }) => id)).toEqual(["a"]);
    expect(days[1]?.steps).toBe(4_000);
  });

  it("puts each record on its own day, a day's runs earliest first", () => {
    const { days } = publicLog({
      ...EMPTY,
      health: [
        {
          day: "2026-10-25",
          weightKg: 82,
          totalSleepSeconds: null,
          restingHeartRateBpm: null,
          vo2Max: null,
        },
      ],
      github: [{ day: "2026-10-24", accounts: [] }],
      // The list arrives newest first.
      runs: [
        run("evening", "2026-10-25", "2026-10-25T18:00:00Z"),
        run("morning", "2026-10-25", "2026-10-25T07:00:00Z"),
        run("before", "2026-10-24", "2026-10-24T07:00:00Z"),
      ],
    });

    expect(days[0]?.runs.map(({ id }) => id)).toEqual(["morning", "evening"]);
    expect(days[0]?.health?.weightKg).toBe(82);
    expect(days[1]?.runs.map(({ id }) => id)).toEqual(["before"]);
    expect(days[1]?.health).toBeNull();
  });

  it("leaves out records older than the days it covers", () => {
    const { days } = publicLog({
      ...EMPTY,
      steps: [{ day: "2026-10-25", steps: 1 }],
      health: [
        {
          day: "2026-06-01",
          weightKg: 80,
          totalSleepSeconds: null,
          restingHeartRateBpm: null,
          vo2Max: null,
        },
      ],
    });

    expect(days.every(({ health }) => health === null)).toBe(true);
  });

  it("names a source that could not be read, and still shows the rest", () => {
    const { days, unavailable } = publicLog({
      ...EMPTY,
      steps: [{ day: "2026-10-25", steps: 1 }],
      github: null,
      runs: null,
    });

    expect(unavailable).toEqual(["github", "runs"]);
    expect(days[0]?.steps).toBe(1);
  });

  it("tells a day with nothing published from a day of 0 steps", () => {
    const { days } = publicLog({
      ...EMPTY,
      steps: [
        { day: "2026-10-25", steps: 0 },
        { day: "2026-10-23", steps: 5 },
      ],
    });

    expect(days.slice(0, 3).map(isEmptyDay)).toEqual([false, true, false]);
  });

  it("puts a finished book on its Finish date, which may be the only thing on that day", () => {
    const book = (title: string, finishedOn: string | null) => ({
      title,
      author: "Ada Example",
      coverUrl: null,
      rating: null,
      finishedOn,
      goodreadsUrl: null,
    });
    const { days } = publicLog({
      ...EMPTY,
      steps: [{ day: "2026-07-13", steps: 9_000 }],
      finishedBooks: [book("Salt Roads", "2026-07-14"), book("Undated", null)],
    });

    // An Unpublished day has nothing else, and still counts as the newest.
    expect(days[0]?.day).toBe("2026-07-14");
    expect(days[0] && isEmptyDay(days[0])).toBe(false);
    expect(days.flatMap((day) => day.finishedBooks.map(({ title }) => title))).toEqual([
      "Salt Roads",
    ]);
  });

  it("has no days when nothing is published", () => {
    expect(publicLog(EMPTY)).toEqual({ days: [], unavailable: [] });
  });
});

describe("dayFromSearch", () => {
  it("accepts a day key and nothing else", () => {
    expect(dayFromSearch("2026-10-25")).toBe("2026-10-25");
    expect(dayFromSearch("2026-13-01")).toBeUndefined();
    expect(dayFromSearch("yesterday")).toBeUndefined();
    expect(dayFromSearch(20261025)).toBeUndefined();
    expect(dayFromSearch(undefined)).toBeUndefined();
  });
});

describe("pickDay", () => {
  const { days } = publicLog({ ...EMPTY, steps: [{ day: "2026-10-25", steps: 1 }] });

  it("shows the day asked for when the page covers it", () => {
    expect(pickDay(days, "2026-10-20")?.day).toBe("2026-10-20");
  });

  it("falls back to the newest day for none, or for one outside the page", () => {
    expect(pickDay(days, undefined)?.day).toBe("2026-10-25");
    expect(pickDay(days, "2019-01-01")?.day).toBe("2026-10-25");
  });

  it("has nothing to show when there are no days", () => {
    expect(pickDay([], "2026-10-25")).toBeNull();
  });
});

describe("average", () => {
  it("ignores missing values rather than counting them as 0", () => {
    expect(average([10, null, 20])).toBe(15);
    expect(average([0, 10])).toBe(5);
    expect(average([null, null])).toBeNull();
  });
});

describe("barShares", () => {
  it("draws a count from zero, with the highest at full height", () => {
    expect(barShares([5_000, null, 10_000, 0])).toEqual([0.5, null, 1, 0]);
  });

  it("draws a reading between the lowest and highest, never as no bar", () => {
    const [low, missing, high, middle] = barShares([80, null, 84, 82], true);
    expect(low).toBeCloseTo(0.2);
    expect(missing).toBeNull();
    expect(high).toBe(1);
    expect(middle).toBeCloseTo(0.6);
  });

  it("does not divide by zero when every value is the same, or all are 0", () => {
    expect(barShares([52, 52], true)).toEqual([1, 1]);
    expect(barShares([0, 0])).toEqual([0, 0]);
    expect(barShares([null])).toEqual([null]);
  });
});

describe("day labels", () => {
  // 25 October 2026 is the day the clocks go back, and 29 March the day they go
  // forward: neither label may slip to the day before.
  it("keep the date of the day key across a clock change", () => {
    expect(dayParts("2026-10-25").dayOfMonth).toBe(25);
    expect(dayParts("2026-10-25").weekday).toContain("Sun");
    expect(formatLongDay("2026-03-29")).toContain("29");
    expect(formatLongDay("2026-03-29")).toContain("Sunday");
    expect(formatLongDay("2026-03-29")).toContain("March");
    expect(formatShortDay("2026-01-01")).toContain("1");
    expect(formatShortDay("2026-01-01")).toContain("Jan");
  });
});
