/**
 * One Local day of the published owner's calories and Macros. A value the day does not have is null,
 * which is not the same as 0. `untrackedFoodDay` is worked out in the view (CONTEXT.md).
 */
export type PublishedCaloriesDay = {
  day: string;
  caloriesEatenKcal: number | null;
  caloriesExpendedKcal: number | null;
  calorieGoalKcal: number | null;
  untrackedFoodDay: boolean;
  proteinEatenG: number | null;
  carbohydratesEatenG: number | null;
  fatEatenG: number | null;
};

/** How many of the most recent days with a row in the view the public page lists. */
export const PUBLISHED_CALORIES_DAYS = 30;
