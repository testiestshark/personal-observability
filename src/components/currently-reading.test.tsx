import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { type CurrentBook, toCurrentBook } from "@/lib/public-site/published-reading";

import { CurrentlyReading } from "./currently-reading";

const book = (over: Partial<CurrentBook> = {}): CurrentBook => ({
  title: "The Tin Lighthouse",
  author: "Ada Example",
  coverUrl: "https://images.example/1.jpg",
  ...over,
});

const covers = (container: HTMLElement) => container.querySelectorAll("img");

describe("CurrentlyReading", () => {
  it("shows each book's cover, title and author, in the order given", () => {
    const { container } = render(
      <CurrentlyReading
        books={[
          book(),
          toCurrentBook({
            position: 1,
            title: "Salt Roads",
            author: "Bo Sample",
            cover_url: "https://images.example/2.jpg",
          }),
        ]}
      />,
    );

    expect(screen.getByRole("region", { name: "Currently reading" })).toBeInTheDocument();
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent(/The Tin Lighthouse.*Ada Example/);
    expect(items[1]).toHaveTextContent(/Salt Roads.*Bo Sample/);
    expect([...covers(container)].map((image) => image.getAttribute("src"))).toEqual([
      "https://images.example/1.jpg",
      "https://images.example/2.jpg",
    ]);
  });

  it("shows a tile of the title when the cover does not load", () => {
    const { container } = render(<CurrentlyReading books={[book()]} />);
    const [cover] = covers(container);
    if (!cover) throw new Error("no cover");

    fireEvent.error(cover);

    expect(covers(container)).toHaveLength(0);
    // Once on the tile and once as text.
    expect(screen.getAllByText("The Tin Lighthouse")).toHaveLength(2);
  });

  it("shows the tile when the book has no cover", () => {
    const { container } = render(<CurrentlyReading books={[book({ coverUrl: null })]} />);
    expect(covers(container)).toHaveLength(0);
    expect(screen.getAllByText("The Tin Lighthouse")).toHaveLength(2);
  });

  it("has no section when nothing is being read", () => {
    const { container } = render(<CurrentlyReading books={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says so when the books could not be read, which is not the same as none", () => {
    render(<CurrentlyReading books={null} />);
    expect(screen.getByText("Can't be shown right now.")).toBeInTheDocument();
  });
});
