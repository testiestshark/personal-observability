// PROTOTYPE for #249. Throwaway: not for main.
// B: a wider, denser cover grid. A books-per-year chart on top that jumps to a year,
// counts in the headings, Want to read behind a tab, undated books as a plain list last.
import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { useState } from "react";

import { BookCover } from "@/components/book-cover";
import { booksByYear, type LinkedBook } from "@/lib/public-site/published-reading";
import { cn } from "@/lib/utils";

import { dayAndMonth, plural, type ReadingData, TitleLink } from "./shared";

function Grid({ books }: { books: (LinkedBook & { finishedOn?: string | null })[] }) {
  return (
    <ul className="mt-4 grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 sm:gap-x-5 lg:grid-cols-6">
      {books.map((book, index) => (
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
            <time dateTime={book.finishedOn} className="block text-xs text-muted-foreground">
              {dayAndMonth(book.finishedOn)}
            </time>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function VariantB({ finished, wanted }: ReadingData) {
  const [tab, setTab] = useState<"finished" | "wanted">("finished");
  const groups = booksByYear(finished);
  const dated = groups.filter((group) => group.year !== null);
  const undated = groups.find((group) => group.year === null)?.books ?? [];
  const most = Math.max(1, ...dated.map((group) => group.books.length));
  const latest = dated[0];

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
        <h1 className="font-display text-2xl leading-tight">Reading</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {plural(finished.length)} finished
          {latest ? `, ${latest.books.length} of them in ${latest.year}` : ""}.
        </p>

        <div className="mt-6 flex gap-1 border-b border-border text-sm">
          {(
            [
              ["finished", `Finished ${finished.length}`],
              ["wanted", `Want to read ${wanted.length}`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={cn(
                "-mb-px border-b-2 px-3 py-2",
                tab === key
                  ? "border-foreground font-medium"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "wanted" ? (
          <Grid books={wanted} />
        ) : (
          <>
            <nav aria-label="Books per year" className="mt-8 flex h-36 items-end gap-2 sm:gap-3">
              {[...dated].reverse().map(({ year, books }) => (
                <a
                  key={year}
                  href={`#finished-${year}`}
                  className="group flex h-full min-w-0 flex-1 flex-col justify-end text-center"
                >
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {books.length}
                  </span>
                  <span
                    className="mt-1 block rounded-t bg-primary/70 group-hover:bg-primary"
                    style={{ height: `${(books.length / most) * 75}%` }}
                  />
                  <span className="mt-1.5 truncate text-xs text-muted-foreground tabular-nums group-hover:text-foreground">
                    {year}
                  </span>
                </a>
              ))}
            </nav>

            <div className="mt-12 space-y-12">
              {dated.map(({ year, books }) => (
                <section key={year} id={`finished-${year}`} className="scroll-mt-6">
                  <h2 className="flex items-baseline gap-3 text-2xl font-semibold tracking-[-0.03em]">
                    {year}
                    <span className="text-sm font-normal tracking-normal text-muted-foreground">
                      {plural(books.length)}
                    </span>
                  </h2>
                  <Grid books={books} />
                </section>
              ))}

              {undated.length > 0 ? (
                <section>
                  <h2 className="flex items-baseline gap-3 text-2xl font-semibold tracking-[-0.03em]">
                    Earlier
                    <span className="text-sm font-normal tracking-normal text-muted-foreground">
                      {plural(undated.length)}, date not recorded
                    </span>
                  </h2>
                  <ul className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
                    {undated.map((book, index) => (
                      <li key={index} className="min-w-0 truncate">
                        <span className="font-medium">
                          <TitleLink book={book} />
                        </span>
                        <span className="text-muted-foreground"> · {book.author}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
