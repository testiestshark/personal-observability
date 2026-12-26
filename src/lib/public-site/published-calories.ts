/**
 * One Local day of the published owner's calories. A value the day does not have is null,
 * which is not the same as 0. `untrackedFoodDay` is worked out in the view (CONTEXT.md).
 */
export type PublishedCaloriesDay = {
  day: string;
  caloriesEatenKcal: number | null;
  caloriesExpendedKcal: number | null;
  calorieGoalKcal: number | null;
  untrackedFoodDay: boolean;
};

/** How many of the most recent days with Garmin data the public page lists. */
export const PUBLISHED_CALORIES_DAYS = 30;
