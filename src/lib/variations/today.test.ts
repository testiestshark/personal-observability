import { describe, expect, it } from "vitest";

import { EMPTY_SITE_DATA, asOf, fiveKBest, parseLondonTime, type SiteData } from "./site-data";
import { sentenceText, staleLine, todaySentences, whenPhrase } from "./today";

/** Two weeks of a plausible record: lifts Mon/Tue/Wed/Fri, runs Thu/Sun. */
function record(at: string): SiteData {
  const now = parseLondonTime(at)!.toISOString();
  const days = Array.from({ length: 21 }, (_, i) =>
    new Date(Date.UTC(2026, 10, 30 + i)).toISOString().slice(0, 10),
  ); // Mon 30 Nov to Sun 20 Dec
  const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
  return {
    ...EMPTY_SITE_DATA,
    now,
    workouts: days
      .filter((d) => [1, 2, 3, 5].includes(weekday(d)))
      .map((d) => ({
        id: d,
        day: d,
        startedAt: `${d}T18:00:00Z`,
        name: "Push",
        durationS: 3600,
        sets: 18,
        volumeKg: 5000,
      })),
    runs: days
      .filter((d) => [4, 7].includes(weekday(d)))
      .map((d, i) => ({
        id: d,
        day: d,
        startedAt: `${d}T08:00:00Z`,
        distanceM: 6000,
        durationS: 1800,
        heartRate: 150,
        temperatureC: 7,
        best5kS: 1300 - i * 10,
      })),
    health: days.map((d) => ({
      day: d,
      weightKg: 84,
      sleepS: 8 * 3600 + 30 * 60,
      restingHr: 48,
      vo2Max: 54,
    })),
    github: days.map((d) => ({ day: d, own: 3, work: 10 })),
    finished: [{ on: "2026-12-13", title: "Dynasty: The Rise and Fall", author: "Tom Holland" }],
    reading: [{ title: "Pax: War and Peace", author: "Tom Holland" }],
  };
}

function page(data: SiteData): string[] {
  return todaySentences(asOf(data)).map(sentenceText);
}

describe("todaySentences", () => {
  it("reports a run and the week's tally on a day with a run", () => {
    const [training] = page(record("2026-12-17T12:00")); // a Thursday
    expect(training).toContain("I ran 6.0 km at 5:00 a kilometre this morning.");
    expect(training).toContain("three lifts and one run this week");
  });

  it("does not see a session that has not happened yet", () => {
    const [training] = page(record("2026-12-17T07:00"));
    expect(training).toContain("I haven't trained yet today. Thursday is usually a run.");
    expect(training).toContain("The last session was yesterday: a push session, 18 sets.");
  });

  it("calls a usual rest day a rest day", () => {
    const [training] = page(record("2026-12-12T15:00")); // a Saturday
    expect(training).toContain("Rest day. Saturdays usually are.");
  });

  it("says a missing night is missing, and gives the one before", () => {
    const data = record("2026-12-17T07:00");
    data.health = data.health.filter((h) => h.day !== "2026-12-17");
    const sleep = page(data)[1];
    expect(sleep).toContain("My watch hasn't said how I slept last night");
    expect(sleep).toContain("The night before was 8h 30m");
  });

  it("admits it cannot speak for today once the sources are two days behind", () => {
    const data = record("2026-12-22T10:00");
    const [training, , , shipped] = page(data);
    expect(training).toContain("nothing has synced since Sunday");
    expect(shipped).toContain("GitHub's count here stops on Sunday.");
    expect(staleLine(asOf(data))).toContain("two days ago");
  });

  it("still reads as sentences with no data at all", () => {
    const sentences = page({
      ...EMPTY_SITE_DATA,
      now: parseLondonTime("2026-12-28T07:00")!.toISOString(),
    });
    expect(sentences).toHaveLength(5);
    for (const sentence of sentences) {
      expect(sentence).not.toMatch(/undefined|NaN|null/);
      expect(sentence.length).toBeGreaterThan(20);
    }
  });

  it("counts the gap to 20:00 from the best 5 km so far", () => {
    const data = asOf(record("2026-12-20T12:00"));
    expect(fiveKBest(data.runs)?.seconds).toBe(1250);
    expect(sentenceText(todaySentences(data)[4]!)).toContain("there are 50 seconds to find");
  });
});

describe("whenPhrase", () => {
  it.each([
    ["2026-12-17", "today"],
    ["2026-12-16", "yesterday"],
    ["2026-12-12", "on Saturday"],
    ["2026-12-01", "on 1 December"],
    ["2025-12-01", "on 1 December 2025"],
  ])("%s is %s", (day, phrase) => {
    expect(whenPhrase(day, "2026-12-17")).toBe(phrase);
  });
});

describe("parseLondonTime", () => {
  it("reads a summer wall-clock time as British Summer Time", () => {
    expect(parseLondonTime("2026-07-01T09:00")?.toISOString()).toBe("2026-07-01T08:00:00.000Z");
  });
  it("rejects anything that is not a date", () => {
    expect(parseLondonTime("tomorrow")).toBeNull();
  });
});
