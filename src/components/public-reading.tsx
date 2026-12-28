import { Link } from "@tanstack/react-router";
import { BookOpen, ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";

import { BookCover } from "@/components/book-cover";
import { ThemeSwitch } from "@/components/theme-switch";
import { trackPointer } from "@/components/track-pointer";
import { formatShortDay } from "@/lib/public-site/public-days";
import {
  booksByYear,
  type CurrentBook,
  type FinishedBook,
  type LinkedBook,
} from "@/lib/public-site/published-reading";

const UNAVAILABLE = "Can't be shown right now.";

function countOf(books: unknown[]): string {
  return `${books.length} ${books.length === 1 ? "book" : "books"}`;
}

/** "71 books finished, 64 to read.", leaving out a list that could not be read. */
function summary(finished: FinishedBook[] | null, wanted: LinkedBook[] | null): string | null {
  const parts = [
    finished?.length ? `${countOf(finished)} finished` : null,
    wanted?.length ? `${wanted.length} to read` : null,
  ].filter(Boolean);
  return parts.length > 0 ? `${parts.join(", ")}.` : null;
}

/**
 * The public reading page: the books being read, then a shelf for each year's finished
 * books, then the ones the owner wants to read. Anyone can open it, so it is given only
 * what the published views hold; a list that is null could not be read.
 *
 * It has the look of the site's other public pages, whose stylesheets the route loads
 * through `publicPageLinks`, and adds public-reading.css for the shelves. It is not built
 * on `PublicPage`: it is wider, and the books being read sit in its header.
 */
export function PublicReading({
  current,
  finished,
  wanted,
}: {
  current: CurrentBook[] | null;
  finished: FinishedBook[] | null;
  wanted: LinkedBook[] | null;
}) {
  const counts = summary(finished, wanted);
  return (
    <main className="ph">
      <div className="ph-head" onPointerMove={trackPointer}>
        <div aria-hidden="true" className="ph-backdrop" />
        <header className="pp-top ph-wrap">
          {/* The bar and the title of the site's other public pages (public-page.css). */}
          <div className="pp-bar">
            <Link to="/" className="ph-latest pp-back">
              <ChevronLeft aria-hidden="true" />
              Home
            </Link>
            <div className="ph-tools">
              <ThemeSwitch />
            </div>
          </div>
          <h1 className="pp-title">Reading</h1>
          {counts ? <p className="ph-note">{counts}</p> : null}
        </header>
        <CurrentlyReading books={current} />
      </div>
      <div className="ph-log" onPointerMove={trackPointer}>
        <div aria-hidden="true" className="ph-logdrop" />
        <div className="ph-wrap pr-shelves">
          <FinishedShelves books={finished} />
          <WantToRead books={wanted} />
        </div>
      </div>
    </main>
  );
}

/** Nothing at all when no book is being read. */
function CurrentlyReading({ books }: { books: CurrentBook[] | null }) {
  if (books?.length === 0) return null;
  return (
    <section aria-labelledby="currently-reading" className="ph-wrap pr-now">
      <h2 id="currently-reading" className="ph-label">
        <BookOpen aria-hidden="true" />
        Currently reading
      </h2>
      {books === null ? (
        <p className="ph-note">{UNAVAILABLE}</p>
      ) : (
        <ul>
          {books.map((book, index) => (
            <li key={index}>
              <BookCover
                key={book.coverUrl}
                title={book.title}
                coverUrl={book.coverUrl}
                className="pr-nowcover"
              />
              <div>
                <p className="pr-nowtitle">{book.title}</p>
                <p className="ph-note">{book.author}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** A shelf for each year, in the order given, then one for the books with no Finish date. */
function FinishedShelves({ books }: { books: FinishedBook[] | null }) {
  if (books === null) {
    return <p className="ph-note pr-gap">Finished books can't be shown right now.</p>;
  }
  if (books.length === 0) {
    return <p className="ph-note pr-gap">No finished books are published yet.</p>;
  }
  return booksByYear(books).map(({ year, books: inYear }) => (
    <Shelf
      key={year ?? "unknown"}
      id={`finished-${year ?? "unknown"}`}
      title={year ?? "Date unknown"}
      figure={year !== null}
      count={countOf(inYear)}
    >
      <CoverRow books={inYear} />
    </Shelf>
  ));
}

/** Nothing at all when there are no books to want. */
function WantToRead({ books }: { books: LinkedBook[] | null }) {
  if (books?.length === 0) return null;
  return (
    <Shelf id="want-to-read" title="Want to read" count={books === null ? null : countOf(books)}>
      {books === null ? <p className="ph-note">{UNAVAILABLE}</p> : <CoverRow books={books} />}
    </Shelf>
  );
}

/** A heading with what it holds beside it, or below it on a narrow screen. */
function Shelf({
  id,
  title,
  figure = false,
  count,
  children,
}: {
  id: string;
  title: string;
  /** The title is a year, set as a large figure. */
  figure?: boolean;
  count: string | null;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="pr-shelf">
      <div className="pr-shelfhead">
        <h2 id={id} className="pr-shelfname" data-figure={figure || undefined}>
          {title}
        </h2>
        {count ? <p className="pr-count">{count}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** Books as one row of raised covers that scrolls sideways. A finished one has its Finish date. */
function CoverRow({ books }: { books: (LinkedBook & { finishedOn?: string | null })[] }) {
  return (
    <ul className="pr-track">
      {books.map((book, index) => (
        <li key={index}>
          <div className="pr-raised">
            <BookCover
              key={book.coverUrl}
              title={book.title}
              coverUrl={book.coverUrl}
              className="w-full rounded-none border-0"
            />
          </div>
          <p className="pr-title">
            {book.goodreadsUrl ? (
              <a href={book.goodreadsUrl} rel="noreferrer">
                {book.title}
              </a>
            ) : (
              book.title
            )}
          </p>
          <p className="pr-sub">{book.author}</p>
          {book.finishedOn ? (
            <time dateTime={book.finishedOn} className="pr-sub">
              {formatShortDay(book.finishedOn)}
            </time>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
