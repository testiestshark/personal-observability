// PROTOTYPE for #249. Throwaway: not for main.
// D: one shelf per year. Each year is a single row of covers that scrolls sideways, so the
// whole page is about ten rows. Reading now is a large block on top; Want to read is a shelf.
import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";

import { BookCover } from "@/components/book-cover";
import { booksByYear, type CurrentBook, type LinkedBook } from "@/lib/public-site/published-reading";

import { dayAndMonth, plural, type ReadingData, TitleLink } from "./shared";

export function Shelf({
  title,
  note,
  books,
}: {
  title: string;
  note: string;
  books: (LinkedBook & { finishedOn?: string | null })[];
}) {
  return (
    <section className="border-t border-border py-6 md:grid md:grid-cols-[9rem_1fr] md:gap-6">
      <div className="mb-3 flex items-baseline gap-3 md:mb-0 md:block">
        <h2 className="text-2xl font-semibold tracking-[-0.03em] md:text-3xl">{title}</h2>
        <p className="text-sm text-muted-foreground md:mt-1">{note}</p>
      </div>
      <ul className="-mx-5 flex snap-x gap-4 overflow-x-auto px-5 pb-3 md:mx-0 md:px-0">
        {books.map((book, index) => (
          <li key={index} className="w-24 shrink-0 snap-start sm:w-28">
            <BookCover
              key={book.coverUrl}
              title={book.title}
              coverUrl={book.coverUrl}
              className="w-full"
            />
            <p className="mt-2 line-clamp-2 text-xs leading-snug font-medium break-words">
              <TitleLink book={book} />
            </p>
            {book.finishedOn ? (
              <time
                dateTime={book.finishedOn}
                className="mt-0.5 block text-xs text-muted-foreground"
              >
                {dayAndMonth(book.finishedOn)}
              </time>
            ) : (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{book.author}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ReadingNow({ current }: { current: CurrentBook[] | null }) {
  if (!current || current.length === 0) return null;
  return (
    <section className="mb-10 rounded-xl bg-muted/50 p-5 sm:p-8">
            <h2 className="text-sm font-medium text-muted-foreground">Reading now</h2>
            <ul className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {current.map((book, index) => (
                <li key={index} className="flex min-w-0 items-center gap-5">
                  <BookCover
                    key={book.coverUrl}
                    title={book.title}
                    coverUrl={book.coverUrl}
                    className="w-24 shrink-0 shadow-lg sm:w-28"
                  />
                  <div className="min-w-0">
                    <p className="line-clamp-3 text-lg leading-snug font-semibold">{book.title}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{book.author}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
  );
}

export function VariantD({ current, finished, wanted }: ReadingData) {
  const groups = booksByYear(finished);

  return (
    <main className="min-h-screen bg-background px-5 py-12 text-foreground">
      <div className="mx-auto w-full max-w-6xl">
        <Link
          to="/"
          className="mb-5 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          Home
        </Link>
        <h1 className="mb-8 font-display text-2xl leading-tight">Reading</h1>

        <ReadingNow current={current} />

        {groups.map(({ year, books }) => (
          <Shelf
            key={year ?? "unknown"}
            title={year ?? "Date unknown"}
            note={plural(books.length)}
            books={books}
          />
        ))}

        {wanted.length > 0 ? (
          <Shelf title="Want to read" note={plural(wanted.length)} books={wanted} />
        ) : null}
      </div>
    </main>
  );
}
