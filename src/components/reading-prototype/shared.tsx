// PROTOTYPE for #249. Throwaway: not for main.
import type {
  CurrentBook,
  FinishedBook,
  LinkedBook,
} from "@/lib/public-site/published-reading";

export type ReadingData = {
  current: CurrentBook[] | null;
  finished: FinishedBook[];
  wanted: LinkedBook[];
};

export function TitleLink({ book }: { book: LinkedBook }) {
  return book.goodreadsUrl ? (
    <a href={book.goodreadsUrl} rel="noreferrer" className="underline-offset-4 hover:underline">
      {book.title}
    </a>
  ) : (
    <>{book.title}</>
  );
}

export function plural(count: number, word = "book") {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" });
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** "2026-12" -> "December" */
export function monthName(yearMonth: string) {
  return MONTH.format(new Date(`${yearMonth}-01T00:00:00Z`));
}

/** "2026-12-27" -> "27 Dec" */
export function dayAndMonth(day: string) {
  return DAY.format(new Date(`${day}T00:00:00Z`));
}

const MONTH_SHORT = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });

/** "2026-12" -> "Dec" */
export function monthShort(yearMonth: string) {
  return MONTH_SHORT.format(new Date(`${yearMonth}-01T00:00:00Z`));
}
