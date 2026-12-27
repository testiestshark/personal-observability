import {
  Flame,
  Footprints,
  HeartPulse,
  type LucideIcon,
  Moon,
  Sparkles,
  Utensils,
} from "lucide-react";
import type { ReactNode } from "react";

import { Card, Figure, Note } from "@/components/day-cards";
import {
  caloriesEatenNote,
  formatSleep,
  formatSleepWindow,
  goalProgress,
} from "@/lib/health/format";
import type { DailyHealth } from "@/lib/health/health.functions";
import type { Macros } from "@/lib/nutrition/calories-eaten";

function formatCount(value: number): string {
  return value.toLocaleString("en-GB");
}

/** A value formatted for a card's figure, or null when the day does not have it. */
function figureOf(
  value: number | null | undefined,
  format: (value: number) => string,
): string | null {
  return value === null || value === undefined ? null : format(value);
}

/**
 * The day's health as cards of the day grid: steps, then recovery and energy, then
 * Calories eaten. `health` is null when nothing has arrived for the day, and every
 * figure is then a dash. `stepsAside` sits opposite the Steps title.
 */
export function HealthTiles({
  health,
  day,
  today,
  stepsAside,
}: {
  health: DailyHealth | null;
  day: string;
  today: string;
  stepsAside?: ReactNode;
}) {
  return (
    <>
      <Card title="Steps" icon={Footprints} className="col-span-2 lg:col-span-5" aside={stepsAside}>
        <Figure value={figureOf(health?.steps, formatCount)} unit="steps" />
        {health ? null : <Note>No Garmin health data has arrived for this day yet.</Note>}
      </Card>

      <ReadingCard
        title="Sleep"
        icon={Moon}
        value={figureOf(health?.totalSleepSeconds, formatSleep)}
        note={health ? formatSleepWindow(health.sleepStartAt, health.sleepEndAt) : undefined}
      />
      <ReadingCard
        title="Resting heart rate"
        icon={HeartPulse}
        value={figureOf(health?.restingHeartRateBpm, String)}
        unit="bpm"
      />
      <ReadingCard
        title="Calories expended"
        icon={Sparkles}
        value={figureOf(health?.totalCaloriesKcal, formatCount)}
        unit="kcal"
        note="Garmin estimate"
      />
      <ReadingCard
        title="Active calories"
        icon={Flame}
        value={figureOf(health?.activeCaloriesKcal, formatCount)}
        unit="kcal"
        note="Movement energy"
      />

      <CaloriesEatenCard health={health} day={day} today={today} />
    </>
  );
}

/** A reading taken at most once a day, in a small card. */
function ReadingCard({
  title,
  icon,
  value,
  unit,
  note,
}: {
  title: string;
  icon: LucideIcon;
  value: string | null;
  unit?: string;
  note?: string | undefined;
}) {
  return (
    <Card title={title} icon={icon} className="col-span-1 lg:col-span-3">
      <Figure value={value} unit={unit} />
      {note ? <Note>{note}</Note> : null}
    </Card>
  );
}

function CaloriesEatenCard({
  health,
  day,
  today,
}: {
  health: DailyHealth | null;
  day: string;
  today: string;
}) {
  const eaten = health?.caloriesEatenKcal;
  const progress = goalProgress(eaten, health?.calorieGoalKcal);
  const note = health ? caloriesEatenNote(eaten, health.calorieGoalKcal, day, today) : undefined;

  return (
    // Not stretched to the height of the GitHub card beside it.
    <Card title="Calories eaten" icon={Utensils} className="col-span-2 lg:col-span-5 lg:self-start">
      <Figure value={figureOf(eaten, formatCount)} unit="kcal" />
      {progress !== null ? (
        <div
          role="progressbar"
          aria-label="Calories eaten against goal"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full rounded-full bg-primary" style={{ width: `${progress * 100}%` }} />
        </div>
      ) : null}
      {note ? <Note>{note}</Note> : null}
      {health?.macros ? <MacrosList macros={health.macros} /> : null}
    </Card>
  );
}

/** The day's Macros in grams, with no goals. The card's own title says they were eaten. */
function MacrosList({ macros }: { macros: Macros }) {
  const rows = [
    { label: "Protein", grams: macros.proteinG },
    { label: "Carbohydrates", grams: macros.carbohydratesG },
    { label: "Fat", grams: macros.fatG },
  ];
  return (
    <dl className="mt-4 grid grid-cols-[repeat(3,auto)] justify-between gap-4 text-sm">
      {rows.map(({ label, grams }) => (
        <div key={label} className="min-w-0">
          <dt className="truncate text-muted-foreground">{label}</dt>
          <dd className="mt-0.5 font-medium tabular-nums">{formatCount(grams)} g</dd>
        </div>
      ))}
    </dl>
  );
}
