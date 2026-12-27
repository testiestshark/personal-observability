import type { GithubDetail } from "@/lib/github/making";

/** One account's published count for one GitHub day, as `published.daily_github` has it. */
export type PublishedGithubRow = {
  day: string;
  detail: GithubDetail;
  /** Every type of contribution summed. The split by type is private. */
  contributions: number;
};

export type PublishedGithubAccount = { name: string; total: number };

/** One GitHub day, a UTC date and not a Local day, with the accounts that have counts. */
export type PublishedGithubDay = { day: string; accounts: PublishedGithubAccount[] };

/** How many of the most recent GitHub days the public page lists. */
export const PUBLISHED_GITHUB_DAYS = 30;

/** Rows to read for that many days: the view has at most one per detail level per day. */
export const PUBLISHED_GITHUB_ROWS = PUBLISHED_GITHUB_DAYS * 2;

/**
 * What the page calls each account, in page order. The owner's own labels stay private,
 * because one could name an organisation.
 */
const ACCOUNTS: { detail: GithubDetail; name: string }[] = [
  { detail: "full", name: "Personal account" },
  { detail: "counts_only", name: "Work account" },
];

/** The view's rows as days, newest first, with the accounts in a fixed order. */
export function publishedGithubDays(rows: PublishedGithubRow[]): PublishedGithubDay[] {
  const days = [...new Set(rows.map((row) => row.day))].sort().reverse();

  return days.slice(0, PUBLISHED_GITHUB_DAYS).map((day) => ({
    day,
    accounts: ACCOUNTS.flatMap(({ detail, name }) =>
      rows
        .filter((row) => row.day === day && row.detail === detail)
        .map((row) => ({ name, total: row.contributions })),
    ),
  }));
}
