/** Protein eaten, Carbohydrates eaten and Fat eaten, in whole grams. See CONTEXT.md. */
export type Macros = {
  proteinG: number;
  carbohydratesG: number;
  fatG: number;
};

/** What the phone delivered for one day. */
export type PhoneNutrition = Macros & { caloriesKcal: number };

/**
 * A day's Calories eaten and Macros. From the switch-over day, the earliest the phone has
 * delivered, only the phone counts, even on a day it missed. Before it, or when the phone has
 * never delivered, Garmin's calories stand and there are no Macros.
 */
export function eatenOnDay({
  day,
  switchOverDay,
  phone,
  garminCaloriesKcal,
}: {
  day: string;
  switchOverDay: string | null;
  phone: PhoneNutrition | null;
  garminCaloriesKcal: number | null;
}): { caloriesEatenKcal: number | null; macros: Macros | null } {
  if (switchOverDay === null || day < switchOverDay) {
    return { caloriesEatenKcal: garminCaloriesKcal, macros: null };
  }
  if (phone === null) return { caloriesEatenKcal: null, macros: null };
  const { caloriesKcal, ...macros } = phone;
  return { caloriesEatenKcal: caloriesKcal, macros };
}
