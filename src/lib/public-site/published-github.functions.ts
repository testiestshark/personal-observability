import { createServerFn } from "@tanstack/react-start";

import {
  PUBLISHED_GITHUB_ROWS,
  publishedGithubDays,
  type PublishedGithubDay,
} from "./published-github";

/**
 * The owner's most recent GitHub contributions, newest day first, as anyone may see
 * them. Null when the read fails: the page then says so rather than failing.
 */
export const getPublishedGithub = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublishedGithubDay[] | null> => {
    const { createPublishedClient } = await import("./published-client.server");
    const { data, error } = await createPublishedClient()
      .from("daily_github")
      .select("day, detail, commits, pull_requests, reviews, issues, unsplit, repositories")
      .order("day", { ascending: false })
      .limit(PUBLISHED_GITHUB_ROWS);

    if (error) {
      console.error("Could not load published GitHub contributions:", error.message);
      return null;
    }
    return publishedGithubDays(data);
  },
);
