import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { formatDayLabel } from "@/lib/weight/units";

import { PublishedGithub } from "./published-github";

const DAY = {
  day: "2026-10-25",
  accounts: [
    {
      name: "Personal account",
      total: 5,
      breakdown: ["3 commits", "2 reviews"],
      repositories: ["o/a", "o/b"],
    },
    { name: "Work account", total: 0, breakdown: [], repositories: [] },
  ],
};

describe("PublishedGithub", () => {
  it("shows each account's counts, and the repositories it may name, under the day", () => {
    render(<PublishedGithub days={[DAY]} />);
    // 25 October is the day the clocks go back: the label must not slip a day.
    expect(screen.getByRole("listitem")).toHaveTextContent(formatDayLabel("2026-10-25"));

    const personal = screen.getByText("Personal account").closest("dl > div");
    expect(personal?.textContent).toBe("Personal account53 commits · 2 reviewsIn o/a, o/b");
    const work = screen.getByText("Work account").closest("dl > div");
    expect(work?.textContent).toBe("Work account0");
  });

  it("says that GitHub's dates are UTC, unlike the rest of the page", () => {
    render(<PublishedGithub days={[DAY]} />);
    expect(screen.getByText(/GitHub dates are in UTC/)).toBeInTheDocument();
  });

  it("says nothing is published when there are no days", () => {
    render(<PublishedGithub days={[]} />);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.getByText(/no GitHub contributions are published/i)).toBeInTheDocument();
  });

  it("says the counts are unavailable, not absent, when they could not be read", () => {
    render(<PublishedGithub days={null} />);
    expect(screen.getByText(/can't be shown right now/i)).toBeInTheDocument();
    expect(screen.queryByText(/are published yet/i)).not.toBeInTheDocument();
  });
});
