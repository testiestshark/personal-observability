import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

import {
  CONTACT_HREF,
  CONTACT_LABEL,
  loadVariation,
  variationHead,
  variationSearch,
} from "@/lib/variations/route";
import {
  average,
  clockTime,
  daysBetween,
  fiveKBest,
  fiveKEfforts,
  hoursMinutes,
  km,
  londonDay,
  longDate,
  months,
  pace,
  plateau,
  shortTitle,
  thousands,
  type Month,
  type SiteData,
} from "@/lib/variations/site-data";

import css from "./-v2.css?url";

const FONTS =
  "https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400&display=swap";

export const Route = createFileRoute("/v/2")({
  validateSearch: variationSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadVariation(deps),
  head: () =>
    variationHead(
      "The Record — Rhys Frampton",
      "A short history of Rhys Frampton, who builds software for vehicle logistics, compiled from his own data.",
      css,
      FONTS,
    ),
  component: Record,
});

type Kind = "Turning point" | "Stall" | "Experiment" | "Entry";
type Entry = { date: string; kind: Kind; text: ReactNode };
type Era = {
  id: string;
  numeral: string;
  title: string;
  span: string;
  /** First and last month drawn on the spine, as YYYY-MM, or null for an era with no data. */
  from: string | null;
  to: string | null;
  lede: ReactNode;
  entries: (Entry | null)[];
};

function Gap({ children }: { children: ReactNode }) {
  return <span className="v2-gap">[RHYS: {children}]</span>;
}

function inYear<T extends { day: string }>(rows: T[], year: string): T[] {
  return rows.filter((r) => r.day.startsWith(year));
}

function eras(data: SiteData): Era[] {
  const today = londonDay(data.now);
  const weights = data.health.filter((h) => h.weightKg !== null);
  const firstWeight = weights[0];
  const peak = weights.reduce<(typeof weights)[number] | null>(
    (top, w) => (!top || (w.weightKg as number) > (top.weightKg as number) ? w : top),
    null,
  );
  const low = weights.reduce<(typeof weights)[number] | null>(
    (bottom, w) => (!bottom || (w.weightKg as number) < (bottom.weightKg as number) ? w : bottom),
    null,
  );
  const scalesOnly = weights.filter((w) => w.day < "2023-01-01").length;
  const firstWorkout = data.workouts[0];
  const dated = data.finished.filter((b) => b.on !== null);
  const firstBook = dated[0];
  const booksIn = (year: string) => dated.filter((b) => b.on!.startsWith(year));
  const sameDay2024 = booksIn("2024").filter((b) => b.on === "2024-12-18").length;
  const silence = data.workouts.filter((w) => w.day > "2023-10-01" && w.day < "2024-02-09").length;
  const spring2025 = data.workouts.filter((w) => w.day > "2025-03-26" && w.day < "2025-05-12");
  const august2025 = data.workouts.filter((w) => w.day.startsWith("2025-08")).length;
  const firstRun = data.runs[0];
  const half = data.runs.find((r) => r.distanceM >= 21_000 && r.distanceM < 22_000);
  const efforts = fiveKEfforts(data.runs);
  const best = fiveKBest(data.runs);
  const vo2 = plateau(data.health.map((h) => ({ day: h.day, value: h.vo2Max })));
  const vo2Peak = Math.max(0, ...data.health.map((h) => h.vo2Max ?? 0));
  const sleep = average(data.health.filter((h) => h.sleepS !== null).map((h) => h.sleepS!));
  const firstOwn = data.github.find((g) => g.own > 0);
  const firstWork = data.github.find((g) => g.work > 0);
  const ownTotal = data.github.reduce((sum, g) => sum + g.own, 0);
  const jan2026 = average(inYear(weights, "2026-01").map((w) => w.weightKg as number));
  const lastWeight = weights.at(-1);

  return [
    {
      id: "before",
      numeral: "I",
      title: "Prehistory",
      span: "to February 2020",
      from: null,
      to: null,
      lede: (
        <>
          I grew up in Wellingborough. No data survives from the period, which is the only reason it
          looks tidy.
        </>
      ),
      entries: [],
    },
    {
      id: "2020",
      numeral: "II",
      title: "The Scales",
      span: "2020 – 2022",
      from: "2020-02",
      to: "2022-12",
      lede: <>For three years the whole record is one number, written down when I remembered.</>,
      entries: [
        firstWeight
          ? {
              date: longDate(firstWeight.day, true),
              kind: "Turning point",
              text: (
                <>
                  The record opens with a weigh-in: {firstWeight.weightKg!.toFixed(1)} kg. Nothing
                  else is measured until 2023. There are {scalesOnly} entries in the three years, at
                  no fixed interval.
                </>
              ),
            }
          : null,
        {
          date: "2021",
          kind: "Stall",
          text: (
            <>
              {inYear(weights, "2021").length || "Few"} weigh-ins in twelve months. The line on the
              left goes up and comes back down and nobody was really watching it, me included.
            </>
          ),
        },
        {
          date: "Undated",
          kind: "Entry",
          text: (
            <>
              I went to Exeter to read Economics with Econometrics. <Gap>the year you started</Gap>
            </>
          ),
        },
      ],
    },
    {
      id: "2023",
      numeral: "III",
      title: "The Log",
      span: "2023",
      from: "2023-01",
      to: "2023-12",
      lede: <>Two more sources begin: what I lift, and what I read.</>,
      entries: [
        firstWorkout
          ? {
              date: longDate(firstWorkout.day, true),
              kind: "Turning point",
              text: (
                <>
                  First logged session in the gym. Every set since has been written down:{" "}
                  {thousands(data.counts.sets)} of them across {thousands(data.workouts.length)}{" "}
                  sessions. {inYear(data.workouts, "2023").length} of those sessions fall in this
                  year.
                </>
              ),
            }
          : null,
        firstBook
          ? {
              date: longDate(firstBook.on!, true),
              kind: "Entry",
              text: (
                <>
                  The reading record opens with <i>{shortTitle(firstBook.title)}</i>, and has two{" "}
                  <i>Hunger Games</i> books finished within three weeks of it. One works with the
                  sources one has. {booksIn("2023").length} books by December.
                </>
              ),
            }
          : null,
        firstWorkout
          ? {
              date: "October 2023 – February 2024",
              kind: "Stall",
              text: (
                <>
                  The gym log stops on 1 October and resumes on 9 February: 131 days,{" "}
                  {silence === 0 ? "no entries" : `${silence} entries`}. The bars on the left show
                  it better than I can excuse it. <Gap>what happened here, in a sentence</Gap>
                </>
              ),
            }
          : null,
      ],
    },
    {
      id: "2024",
      numeral: "IV",
      title: "The Heavy Year",
      span: "2024",
      from: "2024-01",
      to: "2024-12",
      lede: <>More training than any year before it, and more of me.</>,
      entries: [
        peak
          ? {
              date: longDate(peak.day, true),
              kind: "Turning point",
              text: (
                <>
                  {peak.weightKg!.toFixed(1)} kg, the highest figure in the record. Whether that was
                  the plan is not something scales record.
                </>
              ),
            }
          : null,
        firstWorkout
          ? {
              date: "February – December",
              kind: "Entry",
              text: (
                <>
                  {inYear(data.workouts, "2024").length} sessions in eleven months once the log
                  resumes. Consistent, and heavy in both senses.
                </>
              ),
            }
          : null,
        sameDay2024 > 1
          ? {
              date: "18 December 2024",
              kind: "Entry",
              text: (
                <>
                  {sameDay2024} books are marked finished on the same day, which says more about my
                  record-keeping than my reading. {booksIn("2024").length} for the year, several of
                  them about getting rich or getting disciplined.
                </>
              ),
            }
          : null,
      ],
    },
    {
      id: "2025",
      numeral: "V",
      title: "Interruptions",
      span: "2025",
      from: "2025-01",
      to: "2025-12",
      lede: (
        <>A degree finished, about six months of travelling, and a keyboard layout abandoned.</>
      ),
      entries: [
        {
          date: "Early 2025",
          kind: "Experiment",
          text: (
            <>
              I stopped typing on QWERTY and learned the Workman layout instead. Was it worth it?
              Absolutely no idea. It is the one change in this record that nothing measured.{" "}
              <Gap>the month, if you remember it</Gap>
            </>
          ),
        },
        firstWorkout
          ? {
              date: "March – May, and August",
              kind: "Stall",
              text: (
                <>
                  {spring2025.length === 0 ? "Nothing" : `${spring2025.length} sessions`} in the gym
                  log for 47 days from 26 March, and{" "}
                  {august2025 === 1 ? "one session" : `${august2025} sessions`} in all of August.{" "}
                  <Gap>is this the travelling? give dates and rough route</Gap>
                </>
              ),
            }
          : null,
        {
          date: "2025",
          kind: "Turning point",
          text: (
            <>
              A First in Economics with Econometrics from Exeter. The record holds no data on this
              either; it is included on trust. <Gap>graduation month</Gap>
            </>
          ),
        },
        firstWorkout
          ? {
              date: "September – December",
              kind: "Entry",
              text: (
                <>
                  The log steadies:{" "}
                  {
                    data.workouts.filter((w) => w.day >= "2025-09-01" && w.day <= "2025-12-31")
                      .length
                  }{" "}
                  sessions in four months, and the weight line turns downward and keeps going.{" "}
                  {booksIn("2025").length} books, with more history and physics among them than the
                  year before.
                </>
              ),
            }
          : null,
      ],
    },
    {
      id: "2026",
      numeral: "VI",
      title: "Instruments",
      span: "2026",
      from: "2026-01",
      to: today.slice(0, 7) > "2026-12" ? "2026-12" : today.slice(0, 7),
      lede: (
        <>
          I build software for vehicle logistics, an industry still run largely on emailed jobs and
          old systems. This is the year I began measuring nearly everything else.
        </>
      ),
      entries: [
        firstWork
          ? {
              date: longDate(firstWork.day, true),
              kind: "Turning point",
              text: (
                <>
                  Code enters the record. The work is removing manual steps from how vehicles get
                  moved, for people who did not ask for software and will only use it if it is
                  better than their inbox. <Gap>confirm this is when the job began</Gap>
                </>
              ),
            }
          : null,
        firstRun
          ? {
              date: longDate(firstRun.day, true),
              kind: "Experiment",
              text: (
                <>
                  A watch starts reporting in late January and the first recorded run follows:{" "}
                  {km(firstRun.distanceM)} km at {pace(firstRun)} a kilometre.
                  {half
                    ? ` ${Math.round(daysBetween(firstRun.day, half.day) / 7)} weeks later, on ${longDate(half.day)}, a half marathon in ${clockTime(half.durationS)}.`
                    : ""}
                </>
              ),
            }
          : null,
        vo2
          ? {
              date: `${longDate(vo2.since)} – present`,
              kind: "Stall",
              text: (
                <>
                  The watch estimates my VO2 max at {vo2.value}
                  {vo2Peak > vo2.value
                    ? `, down from ${Math.round(vo2Peak)} in the spring,`
                    : ""}{" "}
                  and has not changed its mind in {Math.round(daysBetween(vo2.since, today) / 7)}{" "}
                  weeks.
                  {sleep
                    ? ` Sleep, at an average of ${hoursMinutes(sleep)} a night, is the one measure I have never had to work at.`
                    : ""}
                </>
              ),
            }
          : null,
        firstOwn
          ? {
              date: longDate(firstOwn.day, true),
              kind: "Turning point",
              text: (
                <>
                  First commit to the system that compiles this page: training, health, reading and
                  code pulled into one place, {thousands(ownTotal)} contributions so far. The record
                  begins keeping itself.
                </>
              ),
            }
          : null,
        low && jan2026
          ? {
              date: longDate(low.day, true),
              kind: "Entry",
              text: (
                <>
                  {low.weightKg!.toFixed(1)} kg, the lowest figure in the record, from an average of{" "}
                  {jan2026.toFixed(1)} in January.
                  {lastWeight && lastWeight.day > low.day && lastWeight.day.slice(5, 7) === "12"
                    ? ` The most recent entry, ${longDate(lastWeight.day)}, reads ${lastWeight.weightKg!.toFixed(1)}. It was Christmas.`
                    : ""}
                </>
              ),
            }
          : null,
        best && efforts[0]
          ? {
              date: longDate(best.day, true),
              kind: "Entry",
              text: (
                <>
                  5 km in {clockTime(best.seconds)}. In February it took{" "}
                  {clockTime(efforts[0].seconds)}. {booksIn("2026").length} books finished, the
                  latest two about Rome.
                </>
              ),
            }
          : null,
      ],
    },
    {
      id: "2027",
      numeral: "VII",
      title: "Unwritten",
      span: "2027 –",
      from: null,
      to: null,
      lede: <>What the record does not yet say.</>,
      entries: [
        {
          date: "March 2027",
          kind: "Entry",
          text: (
            <>
              The Cambridge Half. <Gap>race date</Gap>
            </>
          ),
        },
        {
          date: "No date",
          kind: "Entry",
          text: best ? (
            <>
              5 km in under 20 minutes. {Math.max(0, Math.round(best.seconds - 1200))} seconds short
              at the time of writing.
            </>
          ) : (
            <>5 km in under 20 minutes.</>
          ),
        },
        {
          date: "No date",
          kind: "Entry",
          text: (
            <>
              I read about Rome, Buffett and Munger, the 1992 Dream Team and Mr Olympia for the same
              reason: how people reach the top, and then hold on or fall. At 23 I have reached the
              top of nothing, so that part of the record is blank.
            </>
          ),
        },
      ],
    },
  ];
}

// ---------------------------------------------------------------- the spine

const KG_MIN = 76;
const KG_MAX = 108;
const VIEW_H = 1000;

function monthIndex(month: string): number {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return y * 12 + (m - 1);
}

function Spine({
  era,
  all,
  marks,
}: {
  era: Era;
  all: Month[];
  marks: { high: string | null; low: string | null };
}) {
  if (!era.from || !era.to) {
    return (
      <div className="v2-spine v2-spine-empty" aria-hidden="true">
        <span />
      </div>
    );
  }
  const start = monthIndex(era.from);
  const count = monthIndex(era.to) - start + 1;
  const inEra = all.filter((m) => m.month >= era.from! && m.month <= era.to!);
  if (inEra.length === 0) {
    return (
      <div className="v2-spine v2-spine-empty" aria-hidden="true">
        <span />
      </div>
    );
  }
  const y = (month: string, offset = 0.5) =>
    ((monthIndex(month) - start + offset) / count) * VIEW_H;
  const x = (kg: number) => ((kg - KG_MIN) / (KG_MAX - KG_MIN)) * 52 + 2;

  // The weight line, with the neighbouring eras' nearest readings so it joins across them.
  const known = all.filter((m) => m.weightKg !== null);
  const before = known.filter((m) => m.month < era.from!).at(-1);
  const after = known.find((m) => m.month > era.to!);
  const points = [before, ...known.filter((m) => m.month >= era.from! && m.month <= era.to!), after]
    .filter((m): m is Month => !!m)
    .map((m) => `${x(m.weightKg as number).toFixed(1)},${y(m.month).toFixed(1)}`);

  const band = VIEW_H / count;
  const januaries = inEra.filter((m) => m.month.endsWith("-01") || m.month === era.from);
  const julys = inEra.filter((m) => m.month.endsWith("-07"));

  return (
    <div className="v2-spine" aria-hidden="true">
      <svg viewBox={`0 0 100 ${VIEW_H}`} preserveAspectRatio="none">
        {[80, 90, 100].map((kg) => (
          <line key={kg} className="v2-kg" x1={x(kg)} x2={x(kg)} y1="0" y2={VIEW_H} />
        ))}
        {inEra.map((m) => (
          <g key={m.month}>
            {m.lifts > 0 ? (
              <rect
                className="v2-lifts"
                x="60"
                y={y(m.month, 0) + band * 0.12}
                width={(Math.min(m.lifts, 24) / 24) * 19}
                height={band * 0.76}
              />
            ) : null}
            {m.runKm > 0 ? (
              <rect
                className="v2-runs"
                x="81"
                y={y(m.month, 0) + band * 0.12}
                width={(Math.min(m.runKm, 100) / 100) * 19}
                height={band * 0.76}
              />
            ) : null}
          </g>
        ))}
        {points.length > 1 ? <polyline className="v2-weight" points={points.join(" ")} /> : null}
      </svg>
      {[...inEra]
        .filter((m) => m.weightKg !== null && (m.month === marks.high || m.month === marks.low))
        .map((m) => (
          <span
            key={m.month}
            className="v2-mark"
            style={{
              top: `${(y(m.month) / VIEW_H) * 100}%`,
              left: `${x(m.weightKg as number)}%`,
            }}
          >
            {m.month === marks.high ? "peak" : "low"}
          </span>
        ))}
      {januaries.map((m) => (
        <span
          key={m.month}
          className="v2-year"
          style={{ top: `${(y(m.month, 0) / VIEW_H) * 100}%` }}
        >
          {m.month.slice(0, 4)}
        </span>
      ))}
      {julys.map((m) => (
        <span
          key={m.month}
          className="v2-tick"
          style={{ top: `${(y(m.month, 0) / VIEW_H) * 100}%` }}
        >
          Jul
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- the page

function Record() {
  const data = Route.useLoaderData();
  const all = months(data);
  const list = eras(data);
  const weighed = all.filter((m) => m.weightKg !== null);
  const byWeight = [...weighed].sort((p, q) => (p.weightKg as number) - (q.weightKg as number));
  const marks = { high: byWeight.at(-1)?.month ?? null, low: byWeight[0]?.month ?? null };
  const empty = data.health.length + data.workouts.length + data.runs.length === 0;

  return (
    <div className="v2">
      <header className="v2-head">
        <p className="v2-kicker">The Record</p>
        <h1>Rhys Frampton</h1>
        <p className="v2-stand">
          I&rsquo;m 23 and I build software for vehicle logistics. I read other people&rsquo;s lives
          as histories: how they rose, where they stalled, what they did next. This is mine in the
          same form, compiled from my own data. It is short. The sources begin in February 2020 with
          a set of bathroom scales.
        </p>
        <p className="v2-contact">
          Corrections and correspondence: <a href={CONTACT_HREF}>{CONTACT_LABEL}</a>
        </p>
        <nav aria-label="Eras" className="v2-nav">
          <ol>
            {list.map((era) => (
              <li key={era.id}>
                <a href={`#${era.id}`}>
                  <span>{era.numeral}</span> {era.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        {empty ? (
          <p className="v2-note">
            The archive did not open today: no data reached this page. The history is printed below
            without its figures.
          </p>
        ) : (
          <p className="v2-legend">
            <span className="v2-legend-title">Reading the margin.</span> Time runs down the page,
            stretched where more happened. <i className="v2-k-weight" /> weight, 76 to 108 kg, ruled
            at 80, 90 and 100. <i className="v2-k-lifts" /> gym sessions a month.{" "}
            <i className="v2-k-runs" /> kilometres run a month.
          </p>
        )}
      </header>

      <main>
        {list.map((era) => (
          <section key={era.id} id={era.id} className="v2-era" aria-labelledby={`${era.id}-h`}>
            <Spine era={era} all={all} marks={marks} />
            <div className="v2-body">
              <h2 id={`${era.id}-h`}>
                <span className="v2-numeral">{era.numeral}</span>
                {era.title}
                <span className="v2-span">{era.span}</span>
              </h2>
              <p className="v2-lede">{era.lede}</p>
              {era.entries
                .filter((entry): entry is Entry => entry !== null)
                .map((entry) => (
                  <article
                    key={entry.date + entry.kind}
                    className="v2-entry"
                    data-kind={entry.kind}
                  >
                    <p className="v2-date">
                      {entry.kind !== "Entry" ? <b>{entry.kind}. </b> : null}
                      {entry.date}
                    </p>
                    <p>{entry.text}</p>
                  </article>
                ))}
            </div>
          </section>
        ))}
      </main>

      <footer className="v2-foot">
        <p>
          Compiled on {longDate(londonDay(data.now), true)} from a system I built for the purpose.
          Every figure above is read from it when the page is opened; the prose is mine, and so are
          the gaps.
        </p>
        <p>
          If you would like to talk, <a href={CONTACT_HREF}>{CONTACT_LABEL}</a>.
        </p>
      </footer>
    </div>
  );
}
