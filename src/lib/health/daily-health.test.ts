import { beforeEach, describe, expect, it, vi } from "vitest";

import { clearTables, OWNER_ID, tables } from "@/test/fake-tables";

import { getDailyHealth } from "./health.functions";

vi.mock("@/lib/auth/supabase-request.server", () => import("@/test/fake-tables"));

vi.mock("@tanstack/react-start", () => {
  type Validate = (data: unknown) => unknown;
  const serverFn = (validate: Validate = (data) => data) => ({
    validator: serverFn,
    inputValidator: serverFn,
    handler: (run: (ctx: { data: unknown }) => unknown) => async (options?: { data: unknown }) =>
      run({ data: validate(options?.data) }),
  });
  return { createServerFn: () => serverFn() };
});

const garmin = (day: string, consumed: number | null) => ({
  user_id: OWNER_ID,
  source: "garmin",
  day,
  steps: 9_000,
  consumed_calories_kcal: consumed,
  calorie_goal_kcal: 2_500,
  synced_at: `${day}T20:00:00Z`,
});

const phone = (day: string, calories: number) => ({
  user_id: OWNER_ID,
  day,
  calories_kcal: calories,
  protein_g: 150,
  carbohydrates_g: 210,
  fat_g: 60,
});

const healthOn = (day: string) => getDailyHealth({ data: { day } });

beforeEach(clearTables);

describe("Calories eaten and Macros on a day (#239)", () => {
  // The phone first delivered the 20th, and missed the 21st.
  beforeEach(() => {
    tables["daily_health_metrics"] = [
      garmin("2026-12-19", 1_900),
      garmin("2026-12-20", 1_000),
      garmin("2026-12-21", 1_100),
      garmin("2026-12-22", 1_200),
    ];
    tables["daily_nutrition"] = [phone("2026-12-22", 2_200), phone("2026-12-20", 2_000)];
  });

  it("are the phone's on the switch-over day, with Garmin's goal", async () => {
    expect(await healthOn("2026-12-20")).toMatchObject({
      caloriesEatenKcal: 2_000,
      macros: { proteinG: 150, carbohydratesG: 210, fatG: 60 },
      calorieGoalKcal: 2_500,
    });
  });

  it("are the phone's on a later day", async () => {
    expect((await healthOn("2026-12-22"))?.caloriesEatenKcal).toBe(2_200);
  });

  it("are absent on a later day the phone missed, whatever Garmin holds", async () => {
    expect(await healthOn("2026-12-21")).toMatchObject({
      caloriesEatenKcal: null,
      macros: null,
      calorieGoalKcal: 2_500,
      steps: 9_000,
    });
  });

  it("are Garmin's calories and no macros on the day before the switch-over", async () => {
    expect(await healthOn("2026-12-19")).toMatchObject({ caloriesEatenKcal: 1_900, macros: null });
  });

  it("are Garmin's calories and no macros when the phone has never delivered", async () => {
    tables["daily_nutrition"] = [];

    expect(await healthOn("2026-12-21")).toMatchObject({ caloriesEatenKcal: 1_100, macros: null });
  });

  it("keep a logged zero from the phone, which is not a missing day", async () => {
    tables["daily_nutrition"] = [phone("2026-12-20", 0)];

    expect((await healthOn("2026-12-20"))?.caloriesEatenKcal).toBe(0);
  });

  it("show on a day Garmin has nothing for", async () => {
    tables["daily_health_metrics"] = [];

    expect(await healthOn("2026-12-22")).toMatchObject({
      caloriesEatenKcal: 2_200,
      calorieGoalKcal: null,
      steps: null,
      syncedAt: null,
    });
  });
});

it("a day neither Garmin nor the phone has is nothing at all", async () => {
  tables["daily_nutrition"] = [phone("2026-12-20", 2_000)];

  expect(await healthOn("2026-12-21")).toBeNull();
});
