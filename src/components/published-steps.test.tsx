import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PublishedSteps } from "./published-steps";

describe("PublishedSteps", () => {
  it("shows each Local day with its own steps, in the order given", () => {
    render(
      <PublishedSteps
        days={[
          { day: "2026-10-25", steps: 12345 },
          { day: "2026-10-24", steps: 0 },
        ]}
      />,
    );
    const [first, second] = screen.getAllByRole("listitem");
    // 25 October is the day the clocks go back: the label must not slip a day.
    expect(first).toHaveTextContent("25 Oct");
    expect(first).toHaveTextContent("12,345");
    expect(second).toHaveTextContent("24 Oct");
    expect(second).toHaveTextContent(/2026\s*0$/);
  });

  it("says nothing is published when there are no days", () => {
    render(<PublishedSteps days={[]} />);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.getByText(/no steps are published/i)).toBeInTheDocument();
  });

  it("says the steps are unavailable, not absent, when they could not be read", () => {
    render(<PublishedSteps days={null} />);
    expect(screen.getByText(/can't be shown right now/i)).toBeInTheDocument();
    expect(screen.queryByText(/no steps are published/i)).not.toBeInTheDocument();
  });
});
