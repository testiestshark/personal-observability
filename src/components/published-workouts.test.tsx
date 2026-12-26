import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { PublishedWorkoutSummary } from "@/lib/public-site/published-workouts";
import { formatDayLabel } from "@/lib/weight/units";

import { PublishedWorkouts } from "./published-workouts";

// A plain anchor stands in for the router's link, with its target written into the href.
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    search,
    children,
  }: {
    to: string;
    params?: { id: string };
    search?: { page?: number };
    children: ReactNode;
  }) => (
    <a href={to.replace("$id", params?.id ?? "") + (search?.page ? `?page=${search.page}` : "")}>
      {children}
    </a>
  ),
}));

const workout = (overrides: Partial<PublishedWorkoutSummary> = {}): PublishedWorkoutSummary => ({
  id: "w1",
  name: "Push day",
  type: "strength_training",
  localDay: "2026-10-25",
  startedAt: "2026-10-25T10:00:00Z",
  durationSeconds: 3_900,
  activeSets: 12,
  totalReps: 96,
  totalVolumeKg: 5_000,
  ...overrides,
});

describe("PublishedWorkouts", () => {
  it("links each workout to its page, with its Local day and totals", () => {
    render(<PublishedWorkouts result={{ workouts: [workout()], hasOlder: false }} page={1} />);
    const link = screen.getByRole("link", { name: /push day/i });
    expect(link).toHaveAttribute("href", "/workouts/w1");
    expect(link).toHaveTextContent(formatDayLabel("2026-10-25"));
    expect(link).toHaveTextContent("1h 05m · 12 sets · 5,000 kg");
  });

  it("leaves out a total the workout does not have, rather than showing 0 or a dash", () => {
    render(
      <PublishedWorkouts
        result={{
          workouts: [workout({ activeSets: 1, durationSeconds: null, totalVolumeKg: null })],
          hasOlder: false,
        }}
        page={1}
      />,
    );
    expect(screen.getByText("1 set")).toBeInTheDocument();
  });

  it("offers no other pages when everything fits on one", () => {
    render(<PublishedWorkouts result={{ workouts: [workout()], hasOlder: false }} page={1} />);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("leads both ways from a middle page, and to the plain address for the first", () => {
    render(<PublishedWorkouts result={{ workouts: [workout()], hasOlder: true }} page={2} />);
    expect(screen.getByRole("link", { name: "Newer" })).toHaveAttribute("href", "/workouts");
    expect(screen.getByRole("link", { name: "Older" })).toHaveAttribute("href", "/workouts?page=3");
  });

  it("leaves a way back from a page past the last workout", () => {
    render(<PublishedWorkouts result={{ workouts: [], hasOlder: false }} page={9} />);
    expect(screen.getByText(/no workouts this far back/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Newer" })).toBeInTheDocument();
  });

  it("says nothing is published when there are no workouts", () => {
    render(<PublishedWorkouts result={{ workouts: [], hasOlder: false }} page={1} />);
    expect(screen.getByText(/no workouts are published/i)).toBeInTheDocument();
  });

  it("says the workouts are unavailable, not absent, when they could not be read", () => {
    render(<PublishedWorkouts result={null} page={1} />);
    expect(screen.getByText(/can't be shown right now/i)).toBeInTheDocument();
    expect(screen.queryByText(/no workouts are published/i)).not.toBeInTheDocument();
  });
});
