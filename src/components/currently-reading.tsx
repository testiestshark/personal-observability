import { useState } from "react";

import type { CurrentBook } from "@/lib/public-site/published-reading";

/**
 * The books being read now. Nothing at all when there are none; null means they could not
 * be read, which is said instead.
 */
export function CurrentlyReading({ books }: { books: CurrentBook[] | null }) {
  if (books?.length === 0) return null;

  return (
    <section
      aria-labelledby="currently-reading"
      className="mx-auto w-full max-w-5xl px-5 pb-8 sm:pb-10"
    >
      <h2 id="currently-reading" className="text-sm font-medium text-muted-foreground">
        Currently reading
      </h2>
      {books === null ? (
        <p className="mt-2 text-muted-foreground">Can't be shown right now.</p>
      ) : (
        <ul className="mt-3 grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          {books.map((book, index) => (
            <li key={index} className="flex min-w-0 items-center gap-4">
              {/* Keyed, so a cover that failed is not held against the next book. */}
              <BookCover key={book.coverUrl} title={book.title} coverUrl={book.coverUrl} />
              <div className="min-w-0">
                <p className="line-clamp-2 font-medium">{book.title}</p>
                <p className="mt-0.5 truncate text-sm text-muted-foreground">{book.author}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * A cover from Goodreads' image server over a plain tile of the title. The tile is always
 * there, so it also shows for a cover that failed before the page's script was running.
 * Both are decoration: the title is beside them as text.
 */
function BookCover({ title, coverUrl }: { title: string; coverUrl: string | null }) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      aria-hidden="true"
      className="relative aspect-[2/3] w-16 shrink-0 overflow-hidden rounded-md border border-border bg-muted"
    >
      <span className="line-clamp-6 p-1.5 text-[10px] leading-tight font-medium text-muted-foreground">
        {title}
      </span>
      {coverUrl && !failed ? (
        <img
          src={coverUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="absolute inset-0 size-full object-cover"
        />
      ) : null}
    </div>
  );
}
