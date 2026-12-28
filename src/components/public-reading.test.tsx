import { fireEvent, render, screen, within } from "@testing-library/react";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { formatShortDay } from "@/lib/public-site/public-days";
import type { CurrentBook, FinishedBook, LinkedBook } from "@/lib/public-site/published-reading";

import { PublicReading } from "./public-reading";

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { to: string; children: ReactNode };

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ to, children, ...rest }: LinkProps) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

const finished = (over: Partial<FinishedBook> = {}): FinishedBook => ({
  title: "The Tin Lighthouse",
  author: "Ada Example",
  coverUrl: "https://images.example/1.jpg",
  finishedOn: "2026-07-14",
  goodreadsUrl: "https://www.goodreads.com/book/show/4242",
  ...over,
});

const wanted = (over: Partial<LinkedBook> = {}): LinkedBook => ({
  title: "Salt Roads",
  author: "Bo Sample",
  coverUrl: "https://images.example/2.jpg",
  goodreadsUrl: "https://www.goodreads.com/book/show/77",
  ...over,
});

const current = (over: Partial<CurrentBook> = {}): CurrentBook => ({
  title: "Glass Harbour",
  author: "Cy Placeholder",
  coverUrl: "https://images.example/3.jpg",
  ...over,
});

function show(
  books: {
    current?: CurrentBook[] | null;
    finished?: FinishedBook[] | null;
    wanted?: LinkedBook[] | null;
  } = {},
) {
  return render(
    <PublicReading
      current={books.current === undefined ? [] : books.current}
      finished={books.finished === undefined ? [] : books.finished}
      wanted={books.wanted === undefined ? [] : books.wanted}
    />,
  );
}

const shelf = (name: string) => screen.getByRole("region", { name });

describe("PublicReading", () => {
  it("is headed Reading, leads home, and counts the books", () => {
    show({
      finished: [finished(), finished({ finishedOn: null })],
      wanted: [wanted()],
    });

    expect(screen.getByRole("heading", { level: 1, name: "Reading" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
    expect(screen.getByText("2 books finished, 1 to read.")).toBeInTheDocument();
  });

  it("counts only what could be read", () => {
    const { unmount } = show({ finished: [finished()], wanted: null });
    expect(screen.getByText("1 book finished.")).toBeInTheDocument();
    unmount();

    show({ finished: null, wanted: [wanted()] });
    expect(screen.getByText("1 to read.")).toBeInTheDocument();
  });

  describe("Currently reading", () => {
    it("shows each book's cover, title and author, in the order given", () => {
      show({ current: [current(), current({ title: "Paper Tide", author: "Di Standin" })] });

      const items = within(shelf("Currently reading")).getAllByRole("listitem");
      expect(items).toHaveLength(2);
      expect(items[0]).toHaveTextContent(/Glass Harbour.*Cy Placeholder/);
      expect(items[1]).toHaveTextContent(/Paper Tide.*Di Standin/);
      expect(items[0]?.querySelector("img")).toHaveAttribute("src", "https://images.example/3.jpg");
    });

    it("has no section when nothing is being read", () => {
      show({ current: [] });
      expect(screen.queryByRole("region", { name: "Currently reading" })).not.toBeInTheDocument();
    });

    it("says so when the books could not be read, which is not the same as none", () => {
      show({ current: null });
      expect(shelf("Currently reading")).toHaveTextContent("Can't be shown right now.");
    });
  });

  describe("finished books", () => {
    it("shows a book's title, author and Finish date on its year's shelf", () => {
      show({ finished: [finished()] });

      const year = within(shelf("2026"));
      expect(year.getByRole("link", { name: "The Tin Lighthouse" })).toHaveAttribute(
        "href",
        "https://www.goodreads.com/book/show/4242",
      );
      expect(year.getByText("Ada Example")).toBeInTheDocument();
      expect(year.getByText(formatShortDay("2026-07-14"))).toHaveAttribute(
        "datetime",
        "2026-07-14",
      );
    });

    it("has a shelf for each year, in the order given, and says how many books each holds", () => {
      show({
        finished: [
          finished(),
          finished({ title: "Paper Tide", finishedOn: "2026-01-02" }),
          finished({ title: "Old Rope", finishedOn: "2024-02-03" }),
        ],
      });

      const names = screen.getAllByRole("heading", { level: 2 }).map((each) => each.textContent);
      expect(names).toEqual(["2026", "2024"]);
      expect(shelf("2026")).toHaveTextContent("2 books");
      expect(shelf("2024")).toHaveTextContent("1 book");
      expect(shelf("2024")).not.toHaveTextContent("1 books");
    });

    it("shows each Read-through of a book read twice, with its own Finish date", () => {
      show({ finished: [finished(), finished({ finishedOn: "2024-02-03" })] });

      for (const day of ["2026-07-14", "2024-02-03"]) {
        const year = within(shelf(day.slice(0, 4)));
        expect(year.getByRole("link", { name: "The Tin Lighthouse" })).toBeInTheDocument();
        expect(year.getByText(formatShortDay(day))).toHaveAttribute("datetime", day);
      }
    });

    it("shows no link without an address, and no guessed date", () => {
      show({ finished: [finished({ goodreadsUrl: null, finishedOn: null })] });

      const unknown = shelf("Date unknown");
      expect(unknown).toHaveTextContent("The Tin Lighthouse");
      expect(within(unknown).queryByRole("link")).not.toBeInTheDocument();
      expect(unknown.querySelector("time")).toBeNull();
    });

    it("tells apart no books and books that could not be read", () => {
      const { unmount } = show({ finished: [] });
      expect(screen.getByText("No finished books are published yet.")).toBeInTheDocument();
      unmount();

      show({ finished: null });
      expect(screen.getByText("Finished books can't be shown right now.")).toBeInTheDocument();
    });
  });

  describe("Want to read", () => {
    it("shows each book in the order given, linked to its Goodreads page, after the years", () => {
      show({
        finished: [finished()],
        wanted: [wanted(), wanted({ title: "Paper Tide" })],
      });

      const names = screen.getAllByRole("heading", { level: 2 }).map((each) => each.textContent);
      expect(names).toEqual(["2026", "Want to read"]);
      const section = within(shelf("Want to read"));
      const [first, second] = section.getAllByRole("listitem");
      expect(first).toHaveTextContent(/Salt Roads.*Bo Sample/);
      expect(second).toHaveTextContent("Paper Tide");
      expect(section.getByRole("link", { name: "Salt Roads" })).toHaveAttribute(
        "href",
        "https://www.goodreads.com/book/show/77",
      );
    });

    it("has no section when there are none, and says so when they could not be read", () => {
      const { unmount } = show({ wanted: [] });
      expect(screen.queryByRole("region", { name: "Want to read" })).not.toBeInTheDocument();
      unmount();

      show({ wanted: null });
      expect(shelf("Want to read")).toHaveTextContent("Can't be shown right now.");
    });
  });

  it("shows a tile of the title when a cover is missing or does not load", () => {
    const { container } = show({ finished: [finished()], wanted: [wanted({ coverUrl: null })] });
    const covers = () => container.querySelectorAll("img");
    expect(covers()).toHaveLength(1);
    const [cover] = covers();
    if (!cover) throw new Error("no cover");

    fireEvent.error(cover);

    expect(covers()).toHaveLength(0);
    // Once on the tile and once as text.
    expect(screen.getAllByText("The Tin Lighthouse")).toHaveLength(2);
    expect(screen.getAllByText("Salt Roads")).toHaveLength(2);
  });
});
