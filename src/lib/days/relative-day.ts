const MS_PER_DAY = 86_400_000;

/**
 * How far back a day is from today, for the line above its date. Day keys are calendar
 * dates, so they are compared at midnight UTC: a clock change cannot make a day short.
 */
export function relativeDayLabel(day: string, today: string): string {
  const daysAgo = Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / MS_PER_DAY,
  );
  if (daysAgo < 0) return "After today";
  if (daysAgo === 0) return "Today";
  if (daysAgo === 1) return "Yesterday";
  return `${daysAgo} days ago`;
}
