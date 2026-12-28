// PROTOTYPE for #249. Throwaway: not for main.
// C: a ledger. Text first, a thumbnail per row, grouped by month. The latest year is open
// and every other year, the undated books and Want to read are one line that opens.
import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";

import { BookCover } from "@/components/book-cover";
import {
  booksByYear,
  type FinishedBook,
  type LinkedBook,
} from "@/lib/public-site/published-reading";

import { dayAndMonth, monthName, plural, type ReadingData, TitleLink } from "./shared";

function Row({ book, date }: { book: LinkedBook; date?: string | null }) {
  return (
    <li className="flex min-w-0 items-center gap-3 py-2">
      <BookCover
        key={book.coverUrl}
        title={book.title}
        coverUrl={book.coverUrl}
        className="w-9 shrink-0 rounded-sm"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          <TitleLink book={book} />
        </p>
        <p className="truncate text-xs text-muted-foreground">{book.author}</p>
      </div>
      {date ? (
        <time dateTime={date} className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {dayAndMonth(date)}
        </time>
      ) : null}
    </li>
  );
}

function Fold({
  title,
  count,
  open,
  children,
}: {
  title: string;
  count: number;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="group border-t border-border">
      <summary className="flex cursor-pointer list-none items-baseline gap-3 py-4 [&::-webkit-details-marker]:hidden">
        <span className="text-xl font-semibold tracking-[-0.03em]">{title}</span>
        <span className="text-sm text-muted-foreground">{plural(count)}</span>
        <span className="ml-auto text-sm text-muted-foreground group-open:hidden">Show</span>
        <span className="ml-auto hidden text-sm text-muted-foreground group-open:inline">
          Hide
        </span>
      </summary>
      <div className="pb-6">{children}</div>
    </details>
  );
}

function byMonth(books: FinishedBook[]) {
  const months = new Map<string, FinishedBook[]>();
  for (const book of books) {
    const month = book.finishedOn!.slice(0, 7);
    months.set(month, [...(months.get(month) ?? []), book]);
  }
  return [...months];
}

export function VariantC({ current, finished, wanted }: ReadingData) {
  const groups = booksByYear(finished);
  const dated = groups.filter((group) => group.year !== null);
  const undated = groups.find((group) => group.year === null)?.books ?? [];

  return (
    <main className="min-h-screen bg-background px-5 py-12 text-foreground">
      <div className="mx-auto w-full max-w-2xl">
        <Link
          to="/"
          className="mb-5 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          Home
        </Link>
        <h1 className="mb-8 font-display text-2xl leading-tight">Reading</h1>

        {current && current.length > 0 ? (
          <section className="mb-8">
            <h2 className="text-sm font-medium text-muted-foreground">Reading now</h2>
            <ul className="mt-1">
              {current.map((book, index) => (
                <Row key={index} book={{ ...book, goodreadsUrl: null }} />
              ))}
            </ul>
          </section>
        ) : null}

        {dated.map(({ year, books }, index) => (
          <Fold key={year} title={year!} count={books.length} open={index === 0}>
            {byMonth(books).map(([month, inMonth]) => (
              <div key={month} className="sm:grid sm:grid-cols-[7rem_1fr] sm:gap-4">
                <h3 className="pt-3 text-xs font-medium tracking-wide text-muted-foreground uppercase sm:pt-4">
                  {monthName(month)}
                </h3>
                <ul className="divide-y divide-border/60">
                  {inMonth.map((book, row) => (
                    <Row key={row} book={book} date={book.finishedOn} />
                  ))}
                </ul>
              </div>
            ))}
          </Fold>
        ))}

        {undated.length > 0 ? (
          <Fold title="Earlier" count={undated.length}>
            <ul className="divide-y divide-border/60">
              {undated.map((book, row) => (
                <Row key={row} book={book} />
              ))}
            </ul>
          </Fold>
        ) : null}

        {wanted.length > 0 ? (
          <Fold title="Want to read" count={wanted.length}>
            <ul className="divide-y divide-border/60">
              {wanted.map((book, row) => (
                <Row key={row} book={book} />
              ))}
            </ul>
          </Fold>
        ) : null}
      </div>
    </main>
  );
}
