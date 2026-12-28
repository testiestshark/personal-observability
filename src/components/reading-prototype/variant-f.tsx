// PROTOTYPE for #249. Throwaway: not for main.
// F: D, but the latest year is laid out in full as a grid, with nothing hidden off to the
// side. Older years, Date unknown and Want to read stay as shelves. Reading now is one line.
import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";

import { BookCover } from "@/components/book-cover";
import { booksByYear } from "@/lib/public-site/published-reading";

import { dayAndMonth, plural, type ReadingData, TitleLink } from "./shared";
import { Shelf } from "./variant-d";

export function VariantF({ current, finished, wanted }: ReadingData) {
  const groups = booksByYear(finished);
  const latest = groups[0]?.year ? groups[0] : null;
  const rest = latest ? groups.slice(1) : groups;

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
        <h1 className="font-display text-2xl leading-tight">Reading</h1>

        {current && current.length > 0 ? (
          <ul className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
            {current.map((book, index) => (
              <li key={index} className="flex min-w-0 items-center gap-3">
                <BookCover
                  key={book.coverUrl}
                  title={book.title}
                  coverUrl={book.coverUrl}
                  className="w-10 shrink-0 rounded-sm"
                />
                <p className="min-w-0 text-sm">
                  <span className="block text-xs text-muted-foreground">Reading now</span>
                  <span className="font-medium">{book.title}</span>
                  <span className="text-muted-foreground"> · {book.author}</span>
                </p>
              </li>
            ))}
          </ul>
        ) : null}

        {latest ? (
          <section className="mt-10 pb-10">
            <h2 className="flex items-baseline gap-3 text-4xl font-semibold tracking-[-0.03em]">
              {latest.year}
              <span className="text-sm font-normal tracking-normal text-muted-foreground">
                {plural(latest.books.length)}
              </span>
            </h2>
            <ul className="mt-6 grid grid-cols-3 gap-x-4 gap-y-8 sm:grid-cols-4 sm:gap-x-6 lg:grid-cols-6">
              {latest.books.map((book, index) => (
                <li key={index} className="min-w-0">
                  <BookCover
                    key={book.coverUrl}
                    title={book.title}
                    coverUrl={book.coverUrl}
                    className="w-full"
                  />
                  <p className="mt-2 line-clamp-2 text-sm leading-snug font-medium break-words">
                    <TitleLink book={book} />
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{book.author}</p>
                  {book.finishedOn ? (
                    <time
                      dateTime={book.finishedOn}
                      className="block text-xs text-muted-foreground"
                    >
                      {dayAndMonth(book.finishedOn)}
                    </time>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {rest.map(({ year, books }) => (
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
