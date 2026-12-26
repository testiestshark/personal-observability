import { createServerFn } from "@tanstack/react-start";

import { PUBLISHED_CALORIES_DAYS, type PublishedCaloriesDay } from "./published-calories";

/**
 * The owner's most recent daily calories, newest first, as anyone may see them. Null when
 * the read fails: the page then says so rather than failing.
 */
export const getPublishedCalories = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublishedCaloriesDay[] | null> => {
    const { createPublishedClient } = await import("./published-client.server");
    const { data, error } = await createPublishedClient()
      .from("daily_calories")
      .select(
        "day, calories_eaten_kcal, calories_expended_kcal, calorie_goal_kcal, untracked_food_day",
      )
      .order("day", { ascending: false })
      .limit(PUBLISHED_CALORIES_DAYS);

    if (error) {
      console.error("Could not load published calories:", error.message);
      return null;
    }
    return data.map((row) => ({
      day: row.day,
      caloriesEatenKcal: row.calories_eaten_kcal,
      caloriesExpendedKcal: row.calories_expended_kcal,
      calorieGoalKcal: row.calorie_goal_kcal,
      untrackedFoodDay: row.untracked_food_day,
    }));
  },
);
