import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DailyHealth } from "@/lib/health/health.functions";

import { HealthTiles } from "./health-tiles";

const day = "2026-12-20";
const health: DailyHealth = {
  day,
  steps: 9_000,
  activeCaloriesKcal: 500,
  totalCaloriesKcal: 2_600,
  caloriesEatenKcal: 2_000,
  macros: { proteinG: 150, carbohydratesG: 210, fatG: 0 },
  calorieGoalKcal: 2_500,
  sleepStartAt: null,
  sleepEndAt: null,
  totalSleepSeconds: null,
  restingHeartRateBpm: null,
  vo2Max: null,
  sourceSyncedAt: null,
  syncedAt: null,
};

const eatenTile = () => within(screen.getByText("Calories eaten").closest("article")!);

describe("HealthTiles", () => {
  it("shows the Macros in whole grams under Calories eaten", () => {
    render(<HealthTiles health={health} day={day} today={day} />);

    const tile = eatenTile();
    expect(tile.getByText("2,000 kcal")).toBeInTheDocument();
    for (const [label, value] of [
      ["Protein eaten", "150 g"],
      ["Carbohydrates eaten", "210 g"],
      ["Fat eaten", "0 g"],
    ] as const) {
      expect(tile.getByText(label).nextElementSibling).toHaveTextContent(value);
    }
  });

  it("shows nothing in their place when the day has none", () => {
    render(<HealthTiles health={{ ...health, macros: null }} day={day} today={day} />);

    expect(eatenTile().getByText("2,000 kcal")).toBeInTheDocument();
    expect(screen.queryByText(/protein|carbohydrates|fat eaten/i)).not.toBeInTheDocument();
  });
});
