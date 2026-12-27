import { formatShortDay } from "@/lib/public-site/public-days";
import type { FinishedBook, WantedBook } from "@/lib/public-site/published-reading";

import { BookCover } from "./book-cover";

/** Books as covers, 3 per row on every screen. A finished one also shows its Finish date. */
export function BookGrid({ books }: { books: (WantedBook | FinishedBook)[] }) {
  return (
    <ul className="mt-4 grid grid-cols-3 gap-x-3 gap-y-8 sm:gap-x-8 sm:gap-y-10">
      {books.map((book, index) => (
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
          {"finishedOn" in book && book.finishedOn !== null ? (
            <time
              dateTime={book.finishedOn}
              className="mt-1 block text-xs text-muted-foreground sm:text-sm"
            >
              {formatShortDay(book.finishedOn)}
            </time>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
