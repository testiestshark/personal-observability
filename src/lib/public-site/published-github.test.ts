import { describe, expect, it } from "vitest";

import {
  PUBLISHED_GITHUB_DAYS,
  publishedGithubDays,
  type PublishedGithubRow,
} from "./published-github";

const row = (over: Partial<PublishedGithubRow>): PublishedGithubRow => ({
  day: "2026-10-25",
  detail: "full",
  contributions: 0,
  ...over,
});

describe("publishedGithubDays", () => {
  it("puts both accounts under their day, newest day first", () => {
    const days = publishedGithubDays([
      row({ day: "2026-10-24", contributions: 1 }),
      row({ detail: "counts_only", contributions: 2 }),
      row({ contributions: 3 }),
    ]);

    expect(days.map(({ day }) => day)).toEqual(["2026-10-25", "2026-10-24"]);
    expect(days[0]?.accounts).toEqual([
      { name: "Personal account", total: 3 },
      { name: "Work account", total: 2 },
    ]);
    expect(days[1]?.accounts.map(({ name }) => name)).toEqual(["Personal account"]);
  });

  it("publishes a count for each account and nothing else", () => {
    const [day] = publishedGithubDays([row({ contributions: 8 })]);
    expect(day?.accounts[0]).toEqual({ name: "Personal account", total: 8 });
  });

  it("keeps the most recent days when there are more than the page lists", () => {
    const rows = Array.from({ length: PUBLISHED_GITHUB_DAYS + 1 }, (_, index) =>
      row({ day: new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10) }),
    );
    const days = publishedGithubDays(rows);
    expect(days).toHaveLength(PUBLISHED_GITHUB_DAYS);
    expect(days.at(-1)?.day).toBe("2026-01-02");
  });
});
