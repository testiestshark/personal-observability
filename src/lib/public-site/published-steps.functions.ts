import { createServerFn } from "@tanstack/react-start";

import { PUBLISHED_STEPS_DAYS, type PublishedStepsDay } from "./published-steps";

/**
 * The owner's most recent daily steps, newest first, as anyone may see them. Null when
 * the read fails: the page then says so rather than failing.
 */
export const getPublishedSteps = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublishedStepsDay[] | null> => {
    const { createPublishedClient } = await import("./published-client.server");
    const { data, error } = await createPublishedClient()
      .from("daily_steps")
      .select("day, steps")
      .order("day", { ascending: false })
      .limit(PUBLISHED_STEPS_DAYS);

    if (error) {
      console.error("Could not load published steps:", error.message);
      return null;
    }
    return data;
  },
);
