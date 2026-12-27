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
