import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { formatShortDay } from "@/lib/public-site/public-days";
import type { FinishedBook } from "@/lib/public-site/published-reading";

import { FinishedBooks } from "./finished-books";

const book = (over: Partial<FinishedBook> = {}): FinishedBook => ({
  title: "The Tin Lighthouse",
  author: "Ada Example",
  coverUrl: "https://images.example/1.jpg",
  finishedOn: "2026-07-14",
  goodreadsUrl: "https://www.goodreads.com/book/show/4242",
  ...over,
});

describe("FinishedBooks", () => {
  it("shows a book's title, author and Finish date under its year", () => {
    render(<FinishedBooks books={[book()]} />);

    const year = within(screen.getByRole("region", { name: "2026" }));
    expect(year.getByRole("link", { name: "The Tin Lighthouse" })).toHaveAttribute(
      "href",
      "https://www.goodreads.com/book/show/4242",
    );
    expect(year.getByText("Ada Example")).toBeInTheDocument();
    expect(year.getByText(formatShortDay("2026-07-14"))).toHaveAttribute("datetime", "2026-07-14");
  });

  it("shows each Read-through of a book read twice, with its own Finish date", () => {
    render(<FinishedBooks books={[book(), book({ finishedOn: "2024-02-03" })]} />);

    for (const day of ["2026-07-14", "2024-02-03"]) {
      const year = within(screen.getByRole("region", { name: day.slice(0, 4) }));
      expect(year.getByRole("link", { name: "The Tin Lighthouse" })).toBeInTheDocument();
      expect(year.getByText(formatShortDay(day))).toHaveAttribute("datetime", day);
    }
  });

  it("shows no link without an address, and no guessed date", () => {
    render(<FinishedBooks books={[book({ goodreadsUrl: null, finishedOn: null })]} />);

    const unknown = screen.getByRole("region", { name: "Date unknown" });
    expect(unknown).toHaveTextContent("The Tin Lighthouse");
    expect(within(unknown).queryByRole("link")).not.toBeInTheDocument();
    expect(unknown.querySelector("time")).toBeNull();
  });

  it("tells apart no books and books that could not be read", () => {
    const { rerender } = render(<FinishedBooks books={[]} />);
    expect(screen.getByText("No finished books are published yet.")).toBeInTheDocument();
    rerender(<FinishedBooks books={null} />);
    expect(screen.getByText("Finished books can't be shown right now.")).toBeInTheDocument();
  });
});
