import { createServerFn } from "@tanstack/react-start";

import {
  type CurrentBook,
  type FinishedBook,
  toCurrentBook,
  toFinishedBook,
} from "./published-reading";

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

/**
 * The books the owner has finished: latest first, then those with no Finish date, and by
 * title within a day. Null when the read fails.
 */
export const getFinishedBooks = createServerFn({ method: "GET" }).handler(
  async (): Promise<FinishedBook[] | null> => {
    const { createPublishedClient } = await import("./published-client.server");
    const { data, error } = await createPublishedClient()
      .from("finished_books")
      .select("finished_on, title, author, cover_url, rating, goodreads_book_id")
      .order("finished_on", { ascending: false, nullsFirst: false })
      .order("title");

    if (error) {
      console.error("Could not load finished books:", error.message);
      return null;
    }
    return data.map(toFinishedBook);
  },
);
