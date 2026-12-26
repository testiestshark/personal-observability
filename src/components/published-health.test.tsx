import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { formatDayLabel } from "@/lib/weight/units";

import { PublishedHealth } from "./published-health";

const FULL_DAY = {
  day: "2026-10-25",
  weightKg: 82.45,
  totalSleepSeconds: 27_000,
  restingHeartRateBpm: 52,
  vo2Max: 51,
};

/** The value shown beside a reading's name. */
function reading(row: HTMLElement, name: string) {
  return within(row).getByText(name).nextElementSibling?.textContent;
}

describe("PublishedHealth", () => {
  it("shows each reading, with its unit, under its Local day", () => {
    render(<PublishedHealth days={[FULL_DAY]} />);
    const row = screen.getByRole("listitem");
    // 25 October is the day the clocks go back: the label must not slip a day.
    expect(row).toHaveTextContent(formatDayLabel("2026-10-25"));
    expect(row).toHaveTextContent("25 Oct");
    expect(reading(row, "Weight")).toMatch(/^82\.\d kg$/);
    expect(reading(row, "Sleep")).toBe("7h 30m");
    expect(reading(row, "Resting heart rate")).toBe("52 bpm");
    expect(reading(row, "VO2 max")).toBe("51");
  });

  it("leaves out a reading the day does not have, rather than showing 0", () => {
    render(
      <PublishedHealth
        days={[{ ...FULL_DAY, weightKg: null, totalSleepSeconds: null, vo2Max: null }]}
      />,
    );
    const row = screen.getByRole("listitem");
    expect(reading(row, "Resting heart rate")).toBe("52 bpm");
    expect(within(row).queryByText("Weight")).not.toBeInTheDocument();
    expect(within(row).queryByText("Sleep")).not.toBeInTheDocument();
    expect(within(row).queryByText("VO2 max")).not.toBeInTheDocument();
  });

  it("says nothing is published when there are no days", () => {
    render(<PublishedHealth days={[]} />);
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.getByText(/no health readings are published/i)).toBeInTheDocument();
  });

  it("says the readings are unavailable, not absent, when they could not be read", () => {
    render(<PublishedHealth days={null} />);
    expect(screen.getByText(/can't be shown right now/i)).toBeInTheDocument();
    expect(screen.queryByText(/no health readings are published/i)).not.toBeInTheDocument();
  });
});
