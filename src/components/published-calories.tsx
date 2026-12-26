import { formatCalories } from "@/lib/health/format";
import {
  PUBLISHED_CALORIES_DAYS,
  type PublishedCaloriesDay,
} from "@/lib/public-site/published-calories";
import { formatDayLabel } from "@/lib/weight/units";

/** The public site's calories section. `days` is null when they could not be read. */
export function PublishedCalories({ days }: { days: PublishedCaloriesDay[] | null }) {
  return (
    <section aria-labelledby="published-calories" className="mt-10">
      <h2 id="published-calories" className="font-display text-xl leading-tight">
        Calories
      </h2>
      {days === null ? (
        <p className="mt-2 text-sm text-muted-foreground">Calories can't be shown right now.</p>
      ) : days.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">No calories are published yet.</p>
      ) : (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            The most recent {PUBLISHED_CALORIES_DAYS} days with Garmin data.
          </p>
          <ul className="mt-3 divide-y divide-border">
            {days.map((day) => (
              <CaloriesDay key={day.day} day={day} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** One day's three values. A missing one is a neutral "—", never 0. */
function CaloriesDay({ day }: { day: PublishedCaloriesDay }) {
  const values = [
    { name: "Calories eaten", kcal: day.caloriesEatenKcal },
    { name: "Calories expended", kcal: day.caloriesExpendedKcal },
    { name: "Calorie goal", kcal: day.calorieGoalKcal },
  ].filter(({ name }) => !(day.untrackedFoodDay && name === "Calories eaten"));

  return (
    <li className="py-2.5 text-sm">
      <time dateTime={day.day} className="text-muted-foreground">
        {formatDayLabel(day.day)}
      </time>
      {day.untrackedFoodDay ? (
        <p className="mt-1.5">Rhys was being lazy and didn't track his food.</p>
      ) : null}
      <dl className="mt-1.5 grid grid-cols-2 gap-x-6 gap-y-1.5">
        {values.map(({ name, kcal }) => (
          <div key={name}>
            <dt className="text-xs text-muted-foreground">{name}</dt>
            <dd className="font-medium tabular-nums">{formatCalories(kcal)}</dd>
          </div>
        ))}
      </dl>
    </li>
  );
}
