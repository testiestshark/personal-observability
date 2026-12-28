// PROTOTYPE for #249. Throwaway: not for main.
// G: D's year-per-row layout with small covers and no text under them, so a year wraps
// instead of scrolling and the whole page fits in a screen or two. The title, author and
// date are in the cover's tooltip, and the cover links to Goodreads.
import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";

import { BookCover } from "@/components/book-cover";
import { booksByYear, type LinkedBook } from "@/lib/public-site/published-reading";

import { dayAndMonth, plural, type ReadingData } from "./shared";

type WallBook = LinkedBook & { finishedOn?: string | null };

function Wall({ title, note, books }: { title: string; note: string; books: WallBook[] }) {
  return (
    <section className="border-t border-border py-5 md:grid md:grid-cols-[9rem_1fr] md:gap-6">
      <div className="mb-3 flex items-baseline gap-3 md:mb-0 md:block">
        <h2 className="text-2xl font-semibold tracking-[-0.03em] md:text-3xl">{title}</h2>
        <p className="text-sm text-muted-foreground md:mt-1">{note}</p>
      </div>
      <ul className="flex flex-wrap gap-2">
        {books.map((book, index) => {
          const label = [
            book.title,
            book.author,
            book.finishedOn ? dayAndMonth(book.finishedOn) : null,
          ]
            .filter(Boolean)
            .join(" · ");
          const cover = (
            <BookCover
              key={book.coverUrl}
              title={book.title}
              coverUrl={book.coverUrl}
              className="w-14 rounded-sm transition-transform hover:scale-110 sm:w-16"
            />
          );
          return (
            <li key={index} title={label}>
              {book.goodreadsUrl ? (
                <a href={book.goodreadsUrl} rel="noreferrer" aria-label={label}>
                  {cover}
                </a>
              ) : (
                cover
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function VariantG({ current, finished, wanted }: ReadingData) {
  return (
    <main className="min-h-screen bg-background px-5 py-12 text-foreground">
      <div className="mx-auto w-full max-w-5xl">
        <Link
          to="/"
          className="mb-5 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          Home
        </Link>
        <h1 className="mb-8 font-display text-2xl leading-tight">Reading</h1>
        {current && current.length > 0 ? (
          <Wall
            title="Now"
            note={plural(current.length)}
            books={current.map((book) => ({ ...book, goodreadsUrl: null }))}
          />
        ) : null}
        {booksByYear(finished).map(({ year, books }) => (
          <Wall
            key={year ?? "unknown"}
            title={year ?? "Date unknown"}
            note={plural(books.length)}
            books={books}
          />
        ))}
        {wanted.length > 0 ? (
          <Wall title="Want to read" note={plural(wanted.length)} books={wanted} />
        ) : null}
      </div>
    </main>
  );
}
