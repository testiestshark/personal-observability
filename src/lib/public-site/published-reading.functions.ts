import { createServerFn } from "@tanstack/react-start";

import { type CurrentBook, toCurrentBook } from "./published-reading";

/**
 * The books the owner is reading, in Goodreads' order, as anyone may see them. Null when
 * the read fails: the page then says so rather than failing.
 */
export const getCurrentlyReading = createServerFn({ method: "GET" }).handler(
  async (): Promise<CurrentBook[] | null> => {
    const { createPublishedClient } = await import("./published-client.server");
    const { data, error } = await createPublishedClient()
      .from("currently_reading")
      .select("position, title, author, cover_url")
      .order("position");

    if (error) {
      console.error("Could not load the books being read:", error.message);
      return null;
    }
    return data.map(toCurrentBook);
  },
);
