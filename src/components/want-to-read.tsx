import type { LinkedBook } from "@/lib/public-site/published-reading";

import { BookGrid } from "./book-grid";

/**
 * The books the owner wants to read, in the order given. Nothing at all when there are none;
 * null means they could not be read, which is said instead.
 */
export function WantToRead({ books }: { books: LinkedBook[] | null }) {
  if (books?.length === 0) return null;

  return (
    <section aria-labelledby="want-to-read" className="mt-12">
      <h2 id="want-to-read" className="text-2xl font-semibold tracking-[-0.03em]">
        Want to read
      </h2>
      {books === null ? (
        <p className="mt-4 text-muted-foreground">Can't be shown right now.</p>
      ) : (
        <BookGrid books={books} />
      )}
    </section>
  );
}
