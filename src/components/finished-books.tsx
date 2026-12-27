import { formatShortDay } from "@/lib/public-site/public-days";
import { booksByYear, type FinishedBook } from "@/lib/public-site/published-reading";

import { BookCover } from "./book-cover";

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
            <ul className="mt-4 grid grid-cols-3 gap-x-3 gap-y-8 sm:gap-x-8 sm:gap-y-10">
              {finished.map((book, index) => (
                <li key={index} className="min-w-0">
                  <BookCover
                    key={book.coverUrl}
                    title={book.title}
                    coverUrl={book.coverUrl}
                    className="w-full"
                  />
                  <p className="mt-2.5 line-clamp-3 text-sm font-medium break-words sm:text-base">
                    {book.goodreadsUrl ? (
                      <a
                        href={book.goodreadsUrl}
                        rel="noreferrer"
                        className="underline-offset-4 hover:underline"
                      >
                        {book.title}
                      </a>
                    ) : (
                      book.title
                    )}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground sm:text-sm">
                    {book.author}
                  </p>
                  {book.finishedOn === null ? null : (
                    <time
                      dateTime={book.finishedOn}
                      className="mt-1 block text-xs text-muted-foreground sm:text-sm"
                    >
                      {formatShortDay(book.finishedOn)}
                    </time>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
