// The sentences of the "Today" variation. Fixed templates filled from the record: no
// model writes them, so the same data always reads the same way.

import {
  addDays,
  average,
  clockTime,
  daysBetween,
  fiveKBest,
  FIVE_K_TARGET_S,
  hoursMinutes,
  isoWeekday,
  km,
  LIFTS_PER_WEEK,
  londonDay,
  londonHour,
  longDate,
  newestDay,
  pace,
  recentWeeks,
  RUNS_PER_WEEK,
  shortTitle,
  weekdayHabit,
  weekdayName,
  type Book,
  type Run,
  type SiteData,
  type Workout,
} from "./site-data";

export type FactKey = "training" | "sleep" | "reading" | "shipped" | "goal";

/** A run of plain text, or a fact that opens its history. */
export type Part = string | { fact: FactKey; text: string };
export type Sentence = { key: FactKey; parts: Part[] };

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

function word(n: number): string {
  return NUMBER_WORDS[n] ?? String(n);
}

function plural(n: number, noun: string): string {
  return `${word(n)} ${noun}${n === 1 ? "" : "s"}`;
}

/** "today", "yesterday", "on Saturday", or "on 19 December" once a week has passed. */
export function whenPhrase(day: string, today: string): string {
  const ago = daysBetween(day, today);
  if (ago <= 0) return "today";
  if (ago === 1) return "yesterday";
  if (ago < 7) return `on ${weekdayName(day)}`;
  return `on ${longDate(day, day.slice(0, 4) !== today.slice(0, 4))}`;
}

function partOfDay(startedAt: string): string {
  const hour = londonHour(startedAt);
  if (hour < 12) return "this morning";
  if (hour < 17) return "this afternoon";
  return "this evening";
}

const SESSION_NAMES: Record<string, string> = {
  push: "a push session",
  pull: "a pull session",
  upper: "an upper-body session",
  lower: "a lower-body session",
  legs: "a leg session",
};

function sessionName(workout: Workout): string {
  return SESSION_NAMES[workout.name.trim().toLowerCase()] ?? "a session in the gym";
}

function runPhrase(run: Run): string {
  return `${km(run.distanceM)} km at ${pace(run)} a kilometre`;
}

function liftPhrase(workout: Workout): string {
  const sets = workout.sets ? `, ${workout.sets} sets` : "";
  return `${sessionName(workout)}${sets}`;
}

function bookPhrase(book: Book): string {
  return `${shortTitle(book.title)} by ${book.author}`;
}

function trainingSentence(data: SiteData, today: string, hour: number): Part[] {
  const runs = data.runs.filter((r) => r.day === today);
  const lifts = data.workouts.filter((w) => w.day === today);
  const week = recentWeeks(data, 1)[0]!;
  const tally: Part[] = [
    " That makes ",
    {
      fact: "training",
      text: `${plural(week.lifts, "lift")} and ${plural(week.runs, "run")} this week`,
    },
    `, against a plan of ${word(LIFTS_PER_WEEK)} and ${word(RUNS_PER_WEEK)}.`,
  ];

  const run = runs.at(-1);
  const lift = lifts.at(-1);
  if (run && lift) {
    return [
      `I ran ${runPhrase(run)} ${partOfDay(run.startedAt)} and lifted as well: ${liftPhrase(lift)}.`,
      ...tally,
    ];
  }
  if (run) return [`I ran ${runPhrase(run)} ${partOfDay(run.startedAt)}.`, ...tally];
  if (lift) return [`I lifted ${partOfDay(lift.startedAt)}: ${liftPhrase(lift)}.`, ...tally];

  // Nothing today. Say what the day usually holds, then the last thing that happened.
  const lastRun = data.runs.at(-1);
  const lastLift = data.workouts.at(-1);
  const last =
    lastRun && (!lastLift || lastRun.startedAt > lastLift.startedAt)
      ? { day: lastRun.day, text: `a run, ${runPhrase(lastRun)}` }
      : lastLift
        ? { day: lastLift.day, text: liftPhrase(lastLift) }
        : null;
  if (!last) {
    return ["I lift four times a week and run twice, though none of it has reached this page yet."];
  }

  // When no source has reported since before yesterday, today is unknown, not empty.
  const newest = newestDay(data);
  if (newest && daysBetween(newest, today) >= 2 && daysBetween(last.day, today) <= 7) {
    return [
      `I can't say what I've done today: nothing has synced since ${weekdayName(newest)}. The last session I know of was ${whenPhrase(last.day, today)}: ${last.text}. Here is `,
      { fact: "training", text: "how the last twelve weeks went" },
      `, against a plan of ${word(LIFTS_PER_WEEK)} lifts and ${word(RUNS_PER_WEEK)} runs.`,
    ];
  }

  const habit = weekdayHabit(data, isoWeekday(today));
  const name = weekdayName(today);
  const idle = daysBetween(last.day, today);
  let lead: string;
  if (idle > 3) {
    lead = `Nothing recorded for ${word(idle)} days. Either I have stopped or the sync has, and from here the two look the same.`;
  } else if (hour < 9) {
    lead = "I haven't trained yet today.";
    if (habit.run >= 0.5) lead += ` ${name} is usually a run.`;
    else if (habit.lift >= 0.5) lead += ` ${name} is usually the gym.`;
    else lead += ` ${name} is usually a rest day, so that may be it.`;
  } else if (habit.run >= 0.5) {
    lead = `No run yet, and ${name} is usually a run.`;
  } else if (habit.lift >= 0.5) {
    lead = `No gym yet, and ${name} is usually the gym.`;
  } else {
    lead = `Rest day. ${name}s usually are.`;
  }

  const sameWeek = daysBetween(week.start, last.day) >= 0;
  return [
    `${lead} The last session was ${whenPhrase(last.day, today)}: ${last.text}.`,
    ...(sameWeek
      ? tally
      : ([
          " This week stands at ",
          { fact: "training", text: "no lifts and no runs" },
          ` so far, against a plan of ${word(LIFTS_PER_WEEK)} and ${word(RUNS_PER_WEEK)}.`,
        ] satisfies Part[])),
  ];
}

function sleepSentence(data: SiteData, today: string, hour: number): Part[] {
  const nights = data.health.filter((h) => h.sleepS !== null);
  const last = nights.at(-1);
  if (!last) return ["My watch records how I sleep. It has not reported a night yet."];

  const usual = average(
    nights
      .filter((n) => n.day < last.day)
      .slice(-30)
      .map((n) => n.sleepS as number),
  );
  const length = hoursMinutes(last.sleepS as number);
  let compared = ".";
  if (usual !== null) {
    const diff = Math.round(((last.sleepS as number) - usual) / 60);
    if (Math.abs(diff) < 15) compared = `, which is about what I usually get.`;
    else {
      const by =
        Math.abs(diff) >= 60 ? hoursMinutes(Math.abs(diff) * 60) : `${Math.abs(diff)} minutes`;
      compared = `, ${by} ${diff < 0 ? "short of" : "over"} my usual ${hoursMinutes(usual)}.`;
    }
  }

  if (last.day === today) {
    return ["I slept ", { fact: "sleep", text: length }, ` last night${compared}`];
  }
  const lead =
    hour < 9
      ? "My watch hasn't said how I slept last night; it only reports when I open the app."
      : "Last night's sleep never made it off my watch.";
  const when = last.day === addDays(today, -1) ? "The night before" : `The last night I have`;
  const suffix = last.day === addDays(today, -1) ? "" : `, ${whenPhrase(last.day, today)},`;
  return [`${lead} ${when}${suffix} was `, { fact: "sleep", text: length }, compared];
}

function readingSentence(data: SiteData, today: string): Part[] {
  const year = today.slice(0, 4);
  const thisYear = data.finished.filter((b) => b.on?.startsWith(year)).length;
  const lastFinished = data.finished.filter((b) => b.on !== null).at(-1);
  const tally: Part[] =
    thisYear > 0
      ? [" I have finished ", { fact: "reading", text: `${thisYear} books this year` }, "."]
      : lastFinished
        ? [
            " Nothing finished yet this year; ",
            { fact: "reading", text: "the last" },
            ` was ${shortTitle(lastFinished.title)}.`,
          ]
        : [];

  const [first, second, ...rest] = data.reading;
  if (!first) {
    if (!lastFinished) return ["I am not reading anything, as far as this page knows."];
    return [
      `I'm between books. The last one I finished was ${bookPhrase(lastFinished)}, ${whenPhrase(lastFinished.on as string, today)}.`,
      ...tally,
    ];
  }
  if (!second) return [`I'm reading ${bookPhrase(first)}.`, ...tally];
  const more = rest.length ? `, and ${plural(rest.length, "other")}` : "";
  return [`I'm reading ${bookPhrase(first)}, and ${bookPhrase(second)}${more}.`, ...tally];
}

function shippedSentence(data: SiteData, today: string, hour: number): Part[] {
  const last = data.github.at(-1);
  if (!last) return ["I write code most days. GitHub has not told this page about any of it yet."];

  const sevenDays = data.github.filter((g) => g.day > addDays(today, -7));
  const own = sevenDays.reduce((sum, g) => sum + g.own, 0);
  const work = sevenDays.reduce((sum, g) => sum + g.work, 0);
  const week: Part[] = [
    " Over the last seven days: ",
    { fact: "shipped", text: `${own + work} contributions` },
    work > 0 && own > 0
      ? `, ${work} for the day job and ${own} on my own projects, this site among them.`
      : own > 0
        ? ", all on my own projects, this site among them."
        : work > 0
          ? ", all for the day job."
          : ".",
  ];

  const day = data.github.find((g) => g.day === today);
  const count = day ? day.own + day.work : 0;
  if (count > 0) {
    return [
      `I've made ${count} contribution${count === 1 ? "" : "s"} on GitHub today, counting commits, pull requests and issues.`,
      ...week,
    ];
  }
  if (!day && daysBetween(last.day, today) > 1) {
    return [`GitHub's count here stops ${whenPhrase(last.day, today)}.`, ...week];
  }
  return [hour < 10 ? "Nothing shipped yet today." : "Nothing on GitHub today.", ...week];
}

function goalSentence(data: SiteData, today: string): Part[] {
  const best = fiveKBest(data.runs);
  if (!best) {
    return [
      "I'm trying to run 5 km in under 20 minutes, and have the Cambridge Half in March 2027.",
    ];
  }
  const gap = Math.round(best.seconds - FIVE_K_TARGET_S);
  const when = whenPhrase(best.day, today);
  if (gap <= 0) {
    return [
      "I ran 5 km in ",
      { fact: "goal", text: clockTime(best.seconds) },
      ` ${when}, which is under 20 minutes at last. The Cambridge Half is next, in March 2027.`,
    ];
  }
  return [
    "My fastest 5 km is ",
    { fact: "goal", text: clockTime(best.seconds) },
    `, run ${when}. I want it under 20:00, so there are ${gap} seconds to find, and the Cambridge Half comes first, in March 2027.`,
  ];
}

/** A line for when the newest reading is old, or null when the page is current. */
export function staleLine(data: SiteData): string | null {
  const today = londonDay(data.now);
  const newest = newestDay(data);
  if (!newest) return "No source has synced yet, so the sentences below are the defaults.";
  const behind = daysBetween(newest, today);
  if (behind < 2) return null;
  return `The newest reading here is from ${weekdayName(newest)} ${longDate(newest)}, ${word(behind)} days ago. The sentences say so where it matters.`;
}

export function todaySentences(data: SiteData): Sentence[] {
  const today = londonDay(data.now);
  const hour = londonHour(data.now);
  return [
    { key: "training", parts: trainingSentence(data, today, hour) },
    { key: "sleep", parts: sleepSentence(data, today, hour) },
    { key: "reading", parts: readingSentence(data, today) },
    { key: "shipped", parts: shippedSentence(data, today, hour) },
    { key: "goal", parts: goalSentence(data, today) },
  ];
}

export function sentenceText(sentence: Sentence): string {
  return sentence.parts.map((p) => (typeof p === "string" ? p : p.text)).join("");
}
