import { render, screen, within } from "@testing-library/react";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { formatLongDay, publicLog, type PublicSources } from "@/lib/public-site/public-days";

import { PublicHome } from "./public-home";

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  to: string;
  params?: { id: string };
  search?: { day?: string };
  resetScroll?: boolean;
  children: ReactNode;
};

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ to, params, search, resetScroll: _resetScroll, children, ...rest }: LinkProps) => (
    <a
      href={`${to.replace("$id", params?.id ?? "")}${search?.day ? `?day=${search.day}` : ""}`}
      {...rest}
    >
      {children}
    </a>
  ),
}));

const RUN_ID = "0d6c4d0e-8a43-4f8e-9d0a-2f1a8c3f4b77";
const WORKOUT_ID = "7b0f5a52-0f0e-4d0c-9d57-3c1f3f1f6a10";

// 25 October 2026 is the day the clocks go back.
const SOURCES: PublicSources = {
  steps: [
    { day: "2026-10-25", steps: 12_345 },
    { day: "2026-10-24", steps: 0 },
  ],
  health: [
    {
      day: "2026-10-25",
      weightKg: 82.45,
      totalSleepSeconds: 27_000,
      restingHeartRateBpm: 52,
      vo2Max: 51,
    },
  ],
  calories: [
    {
      day: "2026-10-25",
      caloriesEatenKcal: 1964,
      caloriesExpendedKcal: 2980,
      calorieGoalKcal: 2000,
      untrackedFoodDay: false,
      proteinEatenG: 155,
      carbohydratesEatenG: 1205,
      fatEatenG: 0,
    },
    {
      day: "2026-10-24",
      caloriesEatenKcal: null,
      caloriesExpendedKcal: 2500,
      calorieGoalKcal: 2000,
      untrackedFoodDay: true,
      proteinEatenG: null,
      carbohydratesEatenG: null,
      fatEatenG: null,
    },
    {
      day: "2026-10-23",
      caloriesEatenKcal: null,
      caloriesExpendedKcal: 2400,
      calorieGoalKcal: 2000,
      untrackedFoodDay: false,
      proteinEatenG: null,
      carbohydratesEatenG: null,
      fatEatenG: null,
    },
  ],
  github: [
    {
      day: "2026-10-25",
      accounts: [
        { name: "Personal account", total: 3 },
        { name: "Work account", total: 4 },
      ],
    },
  ],
  runs: [
    {
      id: RUN_ID,
      type: "running",
      localDay: "2026-10-25",
      startedAt: "2026-10-25T08:00:00Z",
      durationSeconds: 1_650,
      distanceMeters: 5_000,
    },
  ],
  workouts: [
    {
      id: WORKOUT_ID,
      name: "Push day",
      type: "strength_training",
      localDay: "2026-10-25",
      startedAt: "2026-10-25T17:00:00Z",
      durationSeconds: 3_600,
      activeSets: 18,
      totalReps: 150,
      totalVolumeKg: 5_200,
    },
  ],
  finishedBooks: [
    {
      title: "Salt Roads",
      author: "Bo Sample",
      coverUrl: null,
      finishedOn: "2026-10-24",
      goodreadsUrl: null,
    },
  ],
};

function show(sources: PublicSources, wanted?: string) {
  render(<PublicHome log={publicLog(sources)} reading={[]} wanted={wanted} />);
}

function card(name: string) {
  return screen.getByRole("region", { name });
}

/** The value shown beside a name in a card's list. */
function valueOf(region: HTMLElement, name: string) {
  return within(region).getByText(name).nextElementSibling?.textContent;
}

const LAZY_LINE = /being lazy/i;

describe("PublicHome", () => {
  it("shows the newest day when the URL names none", () => {
    show(SOURCES);

    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      formatLongDay("2026-10-25"),
    );
    expect(card("Steps")).toHaveTextContent("12,345 steps");
    expect(card("Sleep")).toHaveTextContent("7h 30m");
    expect(card("Resting heart rate")).toHaveTextContent("52 bpm");
    expect(card("Weight")).toHaveTextContent(/82\.\d kg/);
    expect(card("VO2 max")).toHaveTextContent("51");
  });

  it("shows the day the URL names, and marks it in the strip", () => {
    show(SOURCES, "2026-10-24");

    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      formatLongDay("2026-10-24"),
    );
    const days = within(screen.getByRole("navigation", { name: "Days" }));
    expect(days.getByRole("link", { current: "date" })).toHaveAccessibleName(
      formatLongDay("2026-10-24"),
    );
    // A day of 0 steps is shown as 0, not as a missing reading.
    expect(card("Steps")).toHaveTextContent("0 steps");
  });

  it("links every day in the strip, the newest without a day in its address", () => {
    show(SOURCES);

    const links = within(screen.getByRole("navigation", { name: "Days" })).getAllByRole("link");
    expect(links).toHaveLength(30);
    expect(links[0]).toHaveAttribute("href", "/");
    expect(links[1]).toHaveAttribute("href", "/?day=2026-10-24");
    expect(links[0]).toHaveAccessibleName(`${formatLongDay("2026-10-25")}, trained`);
  });

  it("steps to the day before and after, and not past either end", () => {
    show(SOURCES, "2026-10-24");
    expect(screen.getByRole("link", { name: "Earlier day" })).toHaveAttribute(
      "href",
      "/?day=2026-10-23",
    );
    expect(screen.getByRole("link", { name: "Later day" })).toHaveAttribute("href", "/");
  });

  it("has no later day to step to from the newest", () => {
    show(SOURCES);
    expect(screen.queryByRole("link", { name: "Later day" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Earlier day" })).toBeInTheDocument();
  });

  it("shows a missing reading as a dash, not as 0", () => {
    show(SOURCES, "2026-10-24");

    const weight = card("Weight");
    expect(weight).toHaveTextContent("—");
    expect(weight).not.toHaveTextContent("0 kg");
  });

  it("shows the day's calories, eaten against the goal", () => {
    show(SOURCES);

    const calories = card("Calories");
    expect(calories).toHaveTextContent("1,964 kcal eaten");
    expect(valueOf(calories, "Expended")).toBe("2,980 kcal");
    expect(valueOf(calories, "Goal")).toBe("2,000 kcal");
    expect(within(calories).queryByText(LAZY_LINE)).not.toBeInTheDocument();
  });

  it("shows the day's Macros in grams, a 0 included", () => {
    show(SOURCES);

    const calories = card("Calories");
    expect(valueOf(calories, "Protein")).toBe("155 g");
    expect(valueOf(calories, "Carbohydrates")).toBe("1,205 g");
    expect(valueOf(calories, "Fat")).toBe("0 g");
  });

  it.each(["2026-10-24", "2026-10-23"])("shows no Macros on %s, which has none", (day) => {
    show(SOURCES, day);

    expect(card("Calories")).not.toHaveTextContent(/protein|carbohydrates|fat/i);
  });

  it("shows the line only on an untracked food day", () => {
    show(SOURCES, "2026-10-24");

    const calories = card("Calories");
    expect(within(calories).getByText(LAZY_LINE)).toBeInTheDocument();
    expect(calories).not.toHaveTextContent("kcal eaten");
    expect(valueOf(calories, "Expended")).toBe("2,500 kcal");
  });

  it("shows a neutral gap for food that is simply missing", () => {
    show(SOURCES, "2026-10-23");

    const calories = card("Calories");
    expect(within(calories).queryByText(LAZY_LINE)).not.toBeInTheDocument();
    expect(calories).toHaveTextContent("—");
    expect(valueOf(calories, "Expended")).toBe("2,400 kcal");
  });

  it("totals GitHub across the accounts, with no split by type and no repository names", () => {
    show(SOURCES);

    const github = card("GitHub");
    expect(github).toHaveTextContent("7 contributions");
    expect(valueOf(github, "Personal account")).toBe("3");
    expect(valueOf(github, "Work account")).toBe("4");
    expect(github).not.toHaveTextContent(/commit|pull request|review|issue/);
    expect(github).not.toHaveTextContent(/\bIn\b/);
  });

  it("links the day's run and workout to their own pages", () => {
    show(SOURCES);

    const training = within(card("Training"));
    expect(training.getByRole("link", { name: /Running/ })).toHaveAttribute(
      "href",
      `/runs/${RUN_ID}`,
    );
    expect(training.getByRole("link", { name: /Push day/ })).toHaveAttribute(
      "href",
      `/workouts/${WORKOUT_ID}`,
    );
    expect(training.getByRole("link", { name: "All runs" })).toHaveAttribute("href", "/runs");
  });

  it("shows a book on the day it was finished, and on no other", () => {
    show(SOURCES, "2026-10-24");
    expect(screen.getByText("Salt Roads").closest("li")).toHaveTextContent("Finished Salt Roads");
    expect(screen.getByRole("link", { name: "Salt Roads" })).toHaveAttribute("href", "/reading");

    show(SOURCES, "2026-10-25");
    expect(screen.getAllByText("Salt Roads")).toHaveLength(1);
  });

  it("says finished books are unavailable when they could not be read", () => {
    show({ ...SOURCES, finishedBooks: null });
    expect(screen.getByText("Finished books can't be shown right now.")).toBeInTheDocument();
  });

  it("says a day had no training, and that a day has nothing published", () => {
    show(SOURCES, "2026-10-20");

    expect(card("Training")).toHaveTextContent(/no run or workout/i);
    expect(screen.getByText(/nothing is published for this day/i)).toBeInTheDocument();
  });

  it("says a source is unavailable, not absent, when it could not be read", () => {
    show({ ...SOURCES, steps: null, runs: null });

    expect(card("Steps")).toHaveTextContent(/can't be shown right now/i);
    expect(card("Training")).toHaveTextContent(/runs can't be shown right now/i);
    expect(card("Training")).not.toHaveTextContent(/no run or workout/i);
    // The rest of the day is still shown.
    expect(card("Sleep")).toHaveTextContent("7h 30m");
  });

  it("counts the runs, the workouts and the books being read on the section links", () => {
    render(
      <PublicHome
        log={publicLog(SOURCES)}
        reading={[{ title: "The Tin Lighthouse", author: "Ada Example", coverUrl: null }]}
        wanted={undefined}
      />,
    );
    const sections = within(screen.getByRole("navigation", { name: "Sections" }));

    expect(sections.getByRole("link", { name: /^Runs/ })).toHaveTextContent("Runs 1 in 30 days");
    expect(sections.getByRole("link", { name: /^Workouts/ })).toHaveTextContent(
      "Workouts 1 in 30 days",
    );
    expect(sections.getByRole("link", { name: /^Reading/ })).toHaveTextContent(
      "Reading 1 on the go",
    );
  });

  it("leads from each section link to that section", () => {
    show(SOURCES);
    const sections = within(screen.getByRole("navigation", { name: "Sections" }));

    expect(sections.getByRole("link", { name: /^Runs/ })).toHaveAttribute("href", "/runs");
    expect(sections.getByRole("link", { name: /^Workouts/ })).toHaveAttribute("href", "/workouts");
    expect(sections.getByRole("link", { name: /^Reading/ })).toHaveAttribute("href", "/reading");
  });

  it("leaves the count off a section link whose source could not be read", () => {
    show({ ...SOURCES, runs: null });
    const sections = within(screen.getByRole("navigation", { name: "Sections" }));

    expect(sections.getByRole("link", { name: /^Runs/ })).toHaveTextContent(/^Runs$/);
    expect(sections.getByRole("link", { name: /^Reading/ })).toHaveTextContent(/^Reading$/);
  });

  it("offers the way back to the latest day from an older one only", () => {
    show(SOURCES, "2026-10-24");
    expect(screen.getByRole("link", { name: "Latest" })).toHaveAttribute("href", "/");
  });

  it("has no link to the latest day on the latest day", () => {
    show(SOURCES);
    expect(screen.queryByRole("link", { name: "Latest" })).not.toBeInTheDocument();
  });

  it("says nothing is published when no source has a day", () => {
    show({
      steps: [],
      health: [],
      calories: [],
      github: [],
      runs: [],
      workouts: [],
      finishedBooks: [],
    });

    expect(screen.getByText(/nothing is published yet/i)).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Days" })).not.toBeInTheDocument();
  });

  it("says the log is unavailable when nothing could be read", () => {
    show({
      steps: null,
      health: null,
      calories: null,
      github: null,
      runs: null,
      workouts: null,
      finishedBooks: null,
    });

    expect(screen.getByText(/can't be shown right now/i)).toBeInTheDocument();
    expect(screen.queryByText(/nothing is published yet/i)).not.toBeInTheDocument();
  });
});
