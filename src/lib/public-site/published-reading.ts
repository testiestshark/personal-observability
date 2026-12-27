/** A row of `published.currently_reading`, as the API returns it. */
export type CurrentlyReadingRow = {
  position: number;
  title: string;
  author: string;
  cover_url: string | null;
};

/** A book the owner is reading, as anyone may see it. */
export type CurrentBook = { title: string; author: string; coverUrl: string | null };

export function toCurrentBook(row: CurrentlyReadingRow): CurrentBook {
  return { title: row.title, author: row.author, coverUrl: row.cover_url };
}

/** A row of `published.finished_books`: one Read-through. */
export type FinishedBookRow = {
  finished_on: string | null;
  title: string;
  author: string;
  cover_url: string | null;
  rating: number | null;
  goodreads_book_id: string | null;
};

/** A finished book, as anyone may see it. */
export type FinishedBook = {
  title: string;
  author: string;
  coverUrl: string | null;
  /** In quarter stars. Null is unrated, which is not 0. */
  rating: number | null;
  /** The Finish date, a Local day. Null is unknown. */
  finishedOn: string | null;
  /** The book's own page on Goodreads, never the owner's copy of it. */
  goodreadsUrl: string | null;
};

export function toFinishedBook(row: FinishedBookRow): FinishedBook {
  return {
    title: row.title,
    author: row.author,
    coverUrl: row.cover_url,
    rating: row.rating,
    finishedOn: row.finished_on,
    goodreadsUrl:
      row.goodreads_book_id === null
        ? null
        : `https://www.goodreads.com/book/show/${encodeURIComponent(row.goodreads_book_id)}`,
  };
}

/**
 * Finished books under the year they were finished, latest year first, then those with no
 * Finish date under a null year. Within a year: latest first, then by title.
 */
export function booksByYear(
  books: FinishedBook[],
): { year: string | null; books: FinishedBook[] }[] {
  const latestFirst = [...books].sort(
    (a, b) =>
      (b.finishedOn ?? "").localeCompare(a.finishedOn ?? "") ||
      a.title.localeCompare(b.title, "en-GB"),
  );
  const years = new Map<string | null, FinishedBook[]>();
  for (const book of latestFirst) {
    // A Finish date is a calendar date, so its year is its text: no timezone can move it.
    const year = book.finishedOn?.slice(0, 4) ?? null;
    years.set(year, [...(years.get(year) ?? []), book]);
  }
  return [...years].map(([year, finished]) => ({ year, books: finished }));
}
