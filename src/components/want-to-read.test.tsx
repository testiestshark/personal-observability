import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { toLinkedBook } from "@/lib/public-site/published-reading";

import { WantToRead } from "./want-to-read";

const row = {
  title: "The Tin Lighthouse",
  author: "Ada Example",
  cover_url: "https://images.example/1.jpg",
  goodreads_book_id: "4242",
};

describe("WantToRead", () => {
  it("shows each book in the order given, linked to its Goodreads page", () => {
    render(
      <WantToRead books={[toLinkedBook(row), toLinkedBook({ ...row, title: "Salt Roads" })]} />,
    );

    const section = within(screen.getByRole("region", { name: "Want to read" }));
    const [first, second] = section.getAllByRole("listitem");
    expect(first).toHaveTextContent(/The Tin Lighthouse.*Ada Example/);
    expect(second).toHaveTextContent("Salt Roads");
    expect(section.getByRole("link", { name: "The Tin Lighthouse" })).toHaveAttribute(
      "href",
      "https://www.goodreads.com/book/show/4242",
    );
  });

  it("shows a book with no cover and no book id, without a link", () => {
    const { container } = render(
      <WantToRead books={[toLinkedBook({ ...row, cover_url: null, goodreads_book_id: null })]} />,
    );

    expect(screen.getByRole("listitem")).toHaveTextContent("The Tin Lighthouse");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
  });

  it("has no section when there are none, and says so when they could not be read", () => {
    const { container, rerender } = render(<WantToRead books={[]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<WantToRead books={null} />);
    expect(screen.getByRole("region", { name: "Want to read" })).toHaveTextContent(
      "Can't be shown right now.",
    );
  });
});
