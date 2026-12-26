/**
 * One Local day of the published owner's weight and health readings. A reading the day
 * does not have is null, which is not the same as 0.
 */
export type PublishedHealthDay = {
  day: string;
  weightKg: number | null;
  totalSleepSeconds: number | null;
  restingHeartRateBpm: number | null;
  vo2Max: number | null;
};

/** How many of the most recent days with a reading the public page lists. */
export const PUBLISHED_HEALTH_DAYS = 30;
