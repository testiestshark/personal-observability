import { Flame, Footprints, HeartPulse, Moon, Sparkles, Utensils } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

import {
  caloriesEatenNote,
  formatCalories,
  formatHeartRate,
  formatSleep,
  formatSleepWindow,
  goalProgress,
} from "@/lib/health/format";
import type { DailyHealth } from "@/lib/health/health.functions";
import type { Macros } from "@/lib/nutrition/calories-eaten";
import { formatDayLabel } from "@/lib/weight/units";

/** Two tiles a row, three rows: calories in and out, then movement, then recovery. */
export function HealthTiles({
  health,
  day,
  today,
}: {
  health: DailyHealth;
  day: string;
  today: string;
}) {
  const eaten = health.caloriesEatenKcal;
  const progress = goalProgress(eaten, health.calorieGoalKcal);

  return (
    <div className="mt-4 grid grid-cols-2 gap-3">
      <MetricCard
        label="Calories eaten"
        value={formatCalories(eaten)}
        note={caloriesEatenNote(eaten, health.calorieGoalKcal, day, today)}
        icon={Utensils}
        footer={health.macros ? <MacrosList macros={health.macros} /> : null}
      >
        {progress !== null ? (
          <div
            role="progressbar"
            aria-label="Calories eaten against goal"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            className="mt-2 h-1 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
        ) : null}
      </MetricCard>
      <MetricCard
        label="Calories expended"
        value={formatCalories(health.totalCaloriesKcal)}
        note="Garmin estimate"
        icon={Sparkles}
      />
      <MetricCard
        label="Active calories"
        value={formatCalories(health.activeCaloriesKcal)}
        note="Movement energy"
        icon={Flame}
      />
      <MetricCard
        label="Steps"
        value={health.steps?.toLocaleString("en-GB") ?? "—"}
        note={day === today ? "Today" : formatDayLabel(day)}
        icon={Footprints}
      />
      <MetricCard
        label="Total sleep"
        value={formatSleep(health.totalSleepSeconds)}
        note={formatSleepWindow(health.sleepStartAt, health.sleepEndAt)}
        icon={Moon}
      />
      <MetricCard
        label="Resting heart rate"
        value={formatHeartRate(health.restingHeartRateBpm)}
        note="Daily resting value"
        icon={HeartPulse}
      />
    </div>
  );
}

/** The day's Macros in grams, with no goals. The tile's own label says they were eaten. */
function MacrosList({ macros }: { macros: Macros }) {
  const rows = [
    { label: "Protein", grams: macros.proteinG },
    { label: "Carbohydrates", grams: macros.carbohydratesG },
    { label: "Fat", grams: macros.fatG },
  ];
  return (
    <dl className="mt-3 grid gap-1 border-t border-border pt-2 text-[10px]">
      {rows.map(({ label, grams }) => (
        <div key={label} className="flex min-w-0 items-baseline justify-between gap-2">
          <dt className="min-w-0 truncate text-muted-foreground">{label}</dt>
          <dd className="shrink-0 tabular-nums text-foreground">
            {grams.toLocaleString("en-GB")} g
          </dd>
        </div>
      ))}
    </dl>
  );
}

function MetricCard({
  label,
  value,
  note,
  icon: Icon,
  children,
  footer,
}: {
  label: string;
  value: string;
  note?: string | undefined;
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  /** Between the value and its note. */
  children?: ReactNode;
  /** Beneath the note. */
  footer?: ReactNode;
}) {
  return (
    <article className="min-w-0 rounded-xl border border-border bg-background/40 p-3.5">
      <div className="flex items-center gap-2 text-muted-foreground">
        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        <span className="truncate text-[11px]">{label}</span>
      </div>
      <p className="mt-3 truncate font-display text-xl text-foreground md:text-2xl">{value}</p>
      {children}
      {note ? <p className="mt-1 truncate text-[10px] text-muted-foreground">{note}</p> : null}
      {footer}
    </article>
  );
}
