import { booksByYear, type FinishedBook } from "@/lib/public-site/published-reading";

import { BookGrid } from "./book-grid";

/** Every finished book by year. `books` is null when they could not be read. */
export function FinishedBooks({ books }: { books: FinishedBook[] | null }) {
  if (books === null) {
    return <p className="text-muted-foreground">Finished books can't be shown right now.</p>;
  }
  if (books.length === 0) {
    return <p className="text-muted-foreground">No finished books are published yet.</p>;
  }

  return (
    <div className="space-y-12">
      {booksByYear(books).map(({ year, books: finished }) => {
        const id = `finished-${year ?? "unknown"}`;
        return (
          <section key={id} aria-labelledby={id}>
            <h2 id={id} className="text-2xl font-semibold tracking-[-0.03em]">
              {year ?? "Date unknown"}
            </h2>
            <BookGrid books={finished} />
          </section>
        );
      })}
    </div>
  );
}
