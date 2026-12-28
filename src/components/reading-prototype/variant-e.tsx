// PROTOTYPE for #249. Throwaway: not for main.
// E: D, but each year's shelf is split into months with a label over each, and on a wide
// screen the shelf has arrow buttons, because sideways scrolling needs a trackpad otherwise.
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef } from "react";

import { BookCover } from "@/components/book-cover";
import { booksByYear, type LinkedBook } from "@/lib/public-site/published-reading";

import { dayAndMonth, monthShort, plural, type ReadingData, TitleLink } from "./shared";
import { ReadingNow } from "./variant-d";

type ShelfBook = LinkedBook & { finishedOn?: string | null };

function groupByMonth(books: ShelfBook[]) {
  const months = new Map<string, ShelfBook[]>();
  for (const book of books) {
    const month = book.finishedOn?.slice(0, 7) ?? "";
    months.set(month, [...(months.get(month) ?? []), book]);
  }
  return [...months];
}

function MonthShelf({ title, note, books }: { title: string; note: string; books: ShelfBook[] }) {
  const track = useRef<HTMLDivElement>(null);
  const scroll = (direction: number) =>
    track.current?.scrollBy({
      left: direction * track.current.clientWidth * 0.8,
      behavior: "smooth",
    });

  return (
    <section className="border-t border-border py-6 md:grid md:grid-cols-[9rem_1fr] md:gap-6">
      <div className="mb-3 flex items-baseline gap-3 md:mb-0 md:block">
        <h2 className="text-2xl font-semibold tracking-[-0.03em] md:text-3xl">{title}</h2>
        <p className="text-sm text-muted-foreground md:mt-1">{note}</p>
        <div className="mt-4 hidden gap-2 md:flex">
          <button
            type="button"
            onClick={() => scroll(-1)}
            aria-label={`Scroll ${title} back`}
            className="rounded-full border border-border p-1.5 text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => scroll(1)}
            aria-label={`Scroll ${title} on`}
            className="rounded-full border border-border p-1.5 text-muted-foreground hover:text-foreground"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div ref={track} className="-mx-5 flex gap-6 overflow-x-auto px-5 pb-3 md:mx-0 md:px-0">
        {groupByMonth(books).map(([month, inMonth]) => (
          <div key={month} className="shrink-0">
            {month ? (
              <h3 className="mb-2 border-b border-border pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {monthShort(month)}
              </h3>
            ) : null}
            <ul className="flex gap-4">
              {inMonth.map((book, index) => (
                <li key={index} className="w-24 shrink-0 sm:w-28">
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
          </div>
        ))}
      </div>
    </section>
  );
}

export function VariantE({ current, finished, wanted }: ReadingData) {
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
        {booksByYear(finished).map(({ year, books }) => (
          <MonthShelf
            key={year ?? "unknown"}
            title={year ?? "Date unknown"}
            note={plural(books.length)}
            books={books}
          />
        ))}
        {wanted.length > 0 ? (
          <MonthShelf title="Want to read" note={plural(wanted.length)} books={wanted} />
        ) : null}
      </div>
    </main>
  );
}
