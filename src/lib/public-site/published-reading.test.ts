import { describe, expect, it } from "vitest";

import { booksByYear, type FinishedBook, toFinishedBook } from "./published-reading";

const row = {
  finished_on: "2026-07-14",
  title: "Salt Roads",
  author: "Bo Sample",
  cover_url: null,
  rating: 4.25,
  goodreads_book_id: "77",
};

const book = (title: string, finishedOn: string | null): FinishedBook => ({
  ...toFinishedBook(row),
  title,
  finishedOn,
});

describe("toFinishedBook", () => {
  it("links to the book's own Goodreads page", () => {
    expect(toFinishedBook(row).goodreadsUrl).toBe("https://www.goodreads.com/book/show/77");
  });

  it("has no link without a book id, and no rating without one", () => {
    const found = toFinishedBook({ ...row, goodreads_book_id: null, rating: null });
    expect(found.goodreadsUrl).toBeNull();
    expect(found.rating).toBeNull();
  });
});

describe("booksByYear", () => {
  it("groups by year in the order given, with no year for an unknown date", () => {
    const groups = booksByYear([
      book("Summer", "2026-07-14"),
      book("New Year's Day", "2026-01-01"),
      book("New Year's Eve", "2025-12-31"),
      book("Undated A", null),
      book("Undated B", null),
    ]);

    expect(groups.map(({ year, books }) => [year, books.map(({ title }) => title)])).toEqual([
      ["2026", ["Summer", "New Year's Day"]],
      ["2025", ["New Year's Eve"]],
      [null, ["Undated A", "Undated B"]],
    ]);
  });

  it("has no groups without books", () => {
    expect(booksByYear([])).toEqual([]);
  });
});
