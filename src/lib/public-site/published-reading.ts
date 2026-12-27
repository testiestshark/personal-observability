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

/** What both views behind /reading say about a book. */
type LinkedBookRow = {
  title: string;
  author: string;
  cover_url: string | null;
  goodreads_book_id: string | null;
};

/** A row of `published.want_to_read`. */
export type WantToReadRow = LinkedBookRow & { position: number };

/** A row of `published.finished_books`: one Read-through. */
export type FinishedBookRow = LinkedBookRow & { finished_on: string | null };

/** A book the owner wants to read, as anyone may see it. */
export type WantedBook = {
  title: string;
  author: string;
  coverUrl: string | null;
  /** The book's own page on Goodreads, never the owner's copy of it. */
  goodreadsUrl: string | null;
};

/** A finished book, as anyone may see it. */
export type FinishedBook = WantedBook & {
  /** The Finish date, a Local day. Null is unknown. */
  finishedOn: string | null;
};

export function toWantedBook(row: LinkedBookRow): WantedBook {
  return {
    title: row.title,
    author: row.author,
    coverUrl: row.cover_url,
    goodreadsUrl:
      row.goodreads_book_id === null
        ? null
        : `https://www.goodreads.com/book/show/${encodeURIComponent(row.goodreads_book_id)}`,
  };
}

export function toFinishedBook(row: FinishedBookRow): FinishedBook {
  return { ...toWantedBook(row), finishedOn: row.finished_on };
}

/**
 * Finished books under the year they were finished, in the order given, which
 * `getFinishedBooks` makes latest first. Those with no Finish date are under a null year.
 */
export function booksByYear(
  books: FinishedBook[],
): { year: string | null; books: FinishedBook[] }[] {
  const years = new Map<string | null, FinishedBook[]>();
  for (const book of books) {
    // A Finish date is a calendar date, so its year is its text: no timezone can move it.
    const year = book.finishedOn?.slice(0, 4) ?? null;
    years.set(year, [...(years.get(year) ?? []), book]);
  }
  return [...years].map(([year, finished]) => ({ year, books: finished }));
}
