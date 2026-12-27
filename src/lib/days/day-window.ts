import { PUBLIC_DAYS } from "@/lib/public-site/public-days";
import { shiftDay } from "@/lib/weight/units";

/** How many days after an older viewed day the strip still shows, so the day sits mid-strip. */
const DAYS_AFTER = 14;

/**
 * The days the private day strip offers, newest first: as many as the public page
 * covers. They end at today while the viewed day is among them. Further back, they
 * move to keep the viewed day in view, and never run past today.
 */
export function dayWindow(viewed: string, today: string): string[] {
  const oldestRecent = shiftDay(today, -(PUBLIC_DAYS - 1));
  const later = shiftDay(viewed, DAYS_AFTER);
  const newest = viewed >= oldestRecent || later > today ? today : later;
  return Array.from({ length: PUBLIC_DAYS }, (_, back) => shiftDay(newest, -back));
}

/** The URL of a day. The newest day is the page with no day in its address. */
export function searchFor(day: string, newest: string): { day: string | undefined } {
  return { day: day === newest ? undefined : day };
}
