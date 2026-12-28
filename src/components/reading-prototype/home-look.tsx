// PROTOTYPE for #249. Throwaway: not for main.
// Round 3: D's structure (Reading now, then one sideways shelf per year) in the look the
// home page got in #272: contour header, dotted band, raised keys and cards, Geist.
//   H: every cover is raised like a key.
//   I: every year is a raised card, with year keys in the header that jump to one.
//   J: a sticky strip of years like the home page's strip of days, and a chart of the
//      year's months beside each shelf. Covers stay flat.
import { Link } from "@tanstack/react-router";
import { BookOpen, ChevronLeft } from "lucide-react";
import type { PointerEvent, ReactNode } from "react";

import { BookCover } from "@/components/book-cover";
import { ThemeSwitch } from "@/components/theme-switch";
import {
  booksByYear,
  type CurrentBook,
  type FinishedBook,
  type LinkedBook,
} from "@/lib/public-site/published-reading";

import { dayAndMonth, plural, type ReadingData, TitleLink } from "./shared";

type ShelfBook = LinkedBook & { finishedOn?: string | null };
type Group = { id: string; title: string; books: ShelfBook[]; year: string | null };

function trackPointer(event: PointerEvent<HTMLDivElement>) {
  if (event.pointerType !== "mouse") return;
  const box = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty("--mx", `${event.clientX - box.left}px`);
  event.currentTarget.style.setProperty("--my", `${event.clientY - box.top}px`);
}

function groupsOf(finished: FinishedBook[], wanted: LinkedBook[]): Group[] {
  const groups: Group[] = booksByYear(finished).map(({ year, books }) => ({
    id: `finished-${year ?? "unknown"}`,
    title: year ?? "Date unknown",
    books,
    year,
  }));
  if (wanted.length > 0) {
    groups.push({ id: "want-to-read", title: "Want to read", books: wanted, year: null });
  }
  return groups;
}

function Frame({
  finished,
  wanted,
  current,
  header,
  strip,
  children,
}: ReadingData & { header?: ReactNode; strip?: ReactNode; children: ReactNode }) {
  return (
    <main className="ph">
      <div className="ph-head" onPointerMove={trackPointer}>
        <div aria-hidden="true" className="ph-backdrop" />
        <header className="ph-wrap rp-top">
          <div className="rp-bar">
            <Link to="/" className="rp-key">
              <ChevronLeft aria-hidden="true" />
              Home
            </Link>
            <div className="ph-tools">
              <ThemeSwitch />
            </div>
          </div>
          <h1 className="ph-name">Reading</h1>
          <p className="ph-note">
            {plural(finished.length)} finished, {wanted.length} to read.
          </p>
          {header}
        </header>
        <ReadingNow current={current} />
      </div>
      <div className="ph-log" onPointerMove={trackPointer}>
        <div aria-hidden="true" className="ph-logdrop" />
        {strip}
        <div className="ph-wrap">{children}</div>
      </div>
    </main>
  );
}

function ReadingNow({ current }: { current: CurrentBook[] | null }) {
  if (!current || current.length === 0) return null;
  return (
    <section className="ph-wrap rp-now">
      <h2 className="ph-label">
        <BookOpen aria-hidden="true" />
        Reading now
      </h2>
      <ul>
        {current.map((book, index) => (
          <li key={index} className="rp-card rp-nowbook">
            <BookCover
              key={book.coverUrl}
              title={book.title}
              coverUrl={book.coverUrl}
              className="w-full"
            />
            <div>
              <p className="rp-nowtitle">{book.title}</p>
              <p className="ph-note">{book.author}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Track({ books, raised }: { books: ShelfBook[]; raised?: boolean }) {
  return (
    <ul className="rp-track">
      {books.map((book, index) => (
        <li key={index}>
          <div className={raised ? "rp-raised" : undefined}>
            <BookCover
              key={book.coverUrl}
              title={book.title}
              coverUrl={book.coverUrl}
              className={raised ? "w-full rounded-none border-0" : "w-full"}
            />
          </div>
          <p className="rp-title">
            <TitleLink book={book} />
          </p>
          {book.finishedOn ? (
            <time dateTime={book.finishedOn} className="rp-sub block">
              {dayAndMonth(book.finishedOn)}
            </time>
          ) : (
            <p className="rp-sub">{book.author}</p>
          )}
        </li>
      ))}
    </ul>
  );
}

function ShelfHead({ group, children }: { group: Group; children?: ReactNode }) {
  return (
    <div>
      <div className="rp-shelfhead">
        <h2 className="rp-year" data-words={group.year ? undefined : ""}>
          {group.title}
        </h2>
        <p className="rp-count">{plural(group.books.length)}</p>
      </div>
      {children}
    </div>
  );
}

export function VariantH(data: ReadingData) {
  return (
    <Frame {...data}>
      <div className="rp-shelves">
        {groupsOf(data.finished, data.wanted).map((group) => (
          <section key={group.id} id={group.id} className="rp-shelf">
            <ShelfHead group={group} />
            <Track books={group.books} raised />
          </section>
        ))}
      </div>
    </Frame>
  );
}

export function VariantI(data: ReadingData) {
  const groups = groupsOf(data.finished, data.wanted);
  return (
    <Frame
      {...data}
      header={
        <nav aria-label="Years" className="rp-years">
          {groups.map((group) => (
            <a key={group.id} href={`#${group.id}`} className="rp-key">
              {group.title}
              <b>{group.books.length}</b>
            </a>
          ))}
        </nav>
      }
    >
      <div className="rp-yearcards">
        {groups.map((group) => (
          <section key={group.id} id={group.id} className="rp-card rp-yearcard">
            <div className="rp-cardhead">
              <h2 className="rp-year" data-words={group.year ? undefined : ""}>
                {group.title}
              </h2>
              <p className="rp-count">{plural(group.books.length)}</p>
            </div>
            <Track books={group.books} />
          </section>
        ))}
      </div>
    </Frame>
  );
}

const MONTHS = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];

function MonthChart({ books }: { books: ShelfBook[] }) {
  const counts = MONTHS.map(
    (month) => books.filter((book) => book.finishedOn?.slice(5, 7) === month).length,
  );
  const most = Math.max(1, ...counts);
  return (
    <>
      <div className="rp-months" role="img" aria-label="Books finished in each month">
        {counts.map((count, index) => (
          <span
            key={index}
            title={`${MONTHS[index]}: ${count}`}
            data-empty={count === 0 ? "" : undefined}
            data-top={count === most && count > 0 ? "" : undefined}
            style={{ height: `${(count / most) * 100}%` }}
          />
        ))}
      </div>
      <div aria-hidden="true" className="rp-axis">
        <span>JAN</span>
        <span>DEC</span>
      </div>
    </>
  );
}

export function VariantJ(data: ReadingData) {
  const groups = groupsOf(data.finished, data.wanted);
  return (
    <Frame
      {...data}
      strip={
        <nav aria-label="Years" className="rp-strip">
          <ol className="ph-wrap">
            {groups.map((group, index) => (
              <li key={group.id}>
                <a href={`#${group.id}`} data-selected={index === 0 ? "" : undefined}>
                  {group.year ?? (group.id === "want-to-read" ? "Want" : "Undated")}
                  <small>{group.books.length}</small>
                </a>
              </li>
            ))}
          </ol>
        </nav>
      }
    >
      <div className="rp-shelves">
        {groups.map((group) => (
          <section key={group.id} id={group.id} className="rp-shelf">
            <ShelfHead group={group}>
              {group.year ? <MonthChart books={group.books} /> : null}
            </ShelfHead>
            <Track books={group.books} />
          </section>
        ))}
      </div>
    </Frame>
  );
}
