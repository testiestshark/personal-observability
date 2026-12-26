import { describe, expect, it } from "vitest";

import {
  PUBLISHED_GITHUB_DAYS,
  publishedGithubDays,
  type PublishedGithubRow,
} from "./published-github";

const row = (over: Partial<PublishedGithubRow>): PublishedGithubRow => ({
  day: "2026-10-25",
  detail: "full",
  commits: 0,
  pull_requests: 0,
  reviews: 0,
  issues: 0,
  unsplit: 0,
  repositories: [],
  ...over,
});

describe("publishedGithubDays", () => {
  it("puts both accounts under their day, newest day first", () => {
    const days = publishedGithubDays([
      row({ day: "2026-10-24", commits: 1 }),
      row({ detail: "counts_only", commits: 2 }),
      row({ commits: 3, repositories: ["o/a"] }),
    ]);

    expect(days.map(({ day }) => day)).toEqual(["2026-10-25", "2026-10-24"]);
    expect(days[0]?.accounts).toEqual([
      { name: "Personal account", total: 3, breakdown: ["3 commits"], repositories: ["o/a"] },
      { name: "Work account", total: 2, breakdown: ["2 commits"], repositories: [] },
    ]);
    expect(days[1]?.accounts.map(({ name }) => name)).toEqual(["Personal account"]);
  });

  it("totals every type, and names only the ones that are not zero", () => {
    const [day] = publishedGithubDays([
      row({ commits: 1, pull_requests: 2, issues: 1, unsplit: 4 }),
    ]);
    expect(day?.accounts[0]).toMatchObject({
      total: 8,
      breakdown: ["1 commit", "2 pull requests", "1 issue", "4 of unknown type"],
    });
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
