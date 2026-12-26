import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { formatDayLabel } from "@/lib/weight/units";

import { PublishedCalories } from "./published-calories";

const LOGGED_DAY = {
  day: "2026-10-25",
  caloriesEatenKcal: 1964,
  caloriesExpendedKcal: 2980,
  calorieGoalKcal: 2000,
  untrackedFoodDay: false,
};

const LAZY_LINE = /being lazy/i;

/** The value shown beside a name. */
function valueOf(row: HTMLElement, name: string) {
  return within(row).getByText(name).nextElementSibling?.textContent;
}

describe("PublishedCalories", () => {
  it("shows the three values under their Local day", () => {
    render(<PublishedCalories days={[LOGGED_DAY]} />);
    const row = screen.getByRole("listitem");
    expect(row).toHaveTextContent(formatDayLabel("2026-10-25"));
    expect(valueOf(row, "Calories eaten")).toBe("1,964 kcal");
    expect(valueOf(row, "Calories expended")).toBe("2,980 kcal");
    expect(valueOf(row, "Calorie goal")).toBe("2,000 kcal");
    expect(within(row).queryByText(LAZY_LINE)).not.toBeInTheDocument();
  });

  it("shows the line only on an untracked food day, and a neutral gap on any other", () => {
    render(
      <PublishedCalories
        days={[
          { ...LOGGED_DAY, day: "2026-10-27", caloriesEatenKcal: null },
          { ...LOGGED_DAY, day: "2026-10-26", caloriesEatenKcal: null, untrackedFoodDay: true },
          LOGGED_DAY,
        ]}
      />,
    );
    const [gap, untracked, logged] = screen.getAllByRole("listitem") as [
      HTMLElement,
      HTMLElement,
      HTMLElement,
    ];
    expect(valueOf(gap, "Calories eaten")).toBe("—");
    expect(within(gap).queryByText(LAZY_LINE)).not.toBeInTheDocument();

    expect(within(untracked).getByText(LAZY_LINE)).toBeInTheDocument();
    expect(within(untracked).queryByText("Calories eaten")).not.toBeInTheDocument();
    expect(valueOf(untracked, "Calories expended")).toBe("2,980 kcal");

    expect(within(logged).queryByText(LAZY_LINE)).not.toBeInTheDocument();
  });

  it("says nothing is published when there are no days", () => {
    render(<PublishedCalories days={[]} />);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.getByText(/no calories are published/i)).toBeInTheDocument();
  });

  it("says the calories are unavailable, not absent, when they could not be read", () => {
    render(<PublishedCalories days={null} />);
    expect(screen.getByText(/can't be shown right now/i)).toBeInTheDocument();
    expect(screen.queryByText(/no calories are published/i)).not.toBeInTheDocument();
  });
});
