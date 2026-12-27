import type { CurrentBook } from "@/lib/public-site/published-reading";

import { BookCover } from "./book-cover";

/**
 * The books being read now. Nothing at all when there are none; null means they could not
 * be read, which is said instead.
 */
export function CurrentlyReading({ books }: { books: CurrentBook[] | null }) {
  if (books?.length === 0) return null;

  return (
    <section
      aria-labelledby="currently-reading"
      className="mx-auto w-full max-w-5xl px-5 pb-8 sm:pb-10"
    >
      <h2 id="currently-reading" className="text-sm font-medium text-muted-foreground">
        Currently reading
      </h2>
      {books === null ? (
        <p className="mt-2 text-muted-foreground">Can't be shown right now.</p>
      ) : (
        <ul className="mt-3 grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          {books.map((book, index) => (
            <li key={index} className="flex min-w-0 items-center gap-4">
              <BookCover
                key={book.coverUrl}
                title={book.title}
                coverUrl={book.coverUrl}
                className="w-16 shrink-0"
              />
              <div className="min-w-0">
                <p className="line-clamp-2 font-medium">{book.title}</p>
                <p className="mt-0.5 truncate text-sm text-muted-foreground">{book.author}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
