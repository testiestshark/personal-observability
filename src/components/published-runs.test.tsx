import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { PublishedRun, PublishedRunSummary } from "@/lib/public-site/published-runs";
import { formatDayLabel } from "@/lib/weight/units";

import { PublishedRunView } from "./published-run";
import { PublishedRuns } from "./published-runs";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ params, children }: { params?: { id: string }; children: ReactNode }) => (
    <a href={`/runs/${params?.id}`}>{children}</a>
  ),
}));

const SUMMARY: PublishedRunSummary = {
  id: "0d6c4d0e-8a43-4f8e-9d0a-2f1a8c3f4b77",
  type: "running",
  localDay: "2026-07-15",
  startedAt: "2026-07-14T23:30:00Z",
  durationSeconds: 1_650,
  distanceMeters: 5_000,
};

const RUN: PublishedRun = {
  ...SUMMARY,
  name: null,
  source: "garmin",
  caloriesKcal: 340,
  averageHeartRateBpm: 152,
  totalSets: null,
  totalReps: null,
  movingDurationSeconds: null,
  elapsedDurationSeconds: null,
  maximumHeartRateBpm: null,
  elevationGainMeters: null,
  elevationLossMeters: null,
  averageSpeedMps: null,
  maximumSpeedMps: null,
  averageCadenceSpm: null,
  maximumCadenceSpm: null,
  averagePowerWatts: null,
  maximumPowerWatts: null,
  normalizedPowerWatts: null,
  aerobicTrainingEffect: null,
  anaerobicTrainingEffect: null,
  laps: [0, 1].map((position) => ({
    position,
    distanceMeters: 1_000,
    durationSeconds: 330,
    averageHeartRateBpm: 150,
    elevationGainMeters: 1,
    elevationLossMeters: 1,
  })),
  weather: {
    temperatureC: 11,
    relativeHumidityPercent: 80,
    windSpeedMph: 7,
    precipitationMm: 0,
  },
};

describe("PublishedRuns", () => {
  it("links each run to its page, with its Local day, start time, distance and pace", () => {
    render(<PublishedRuns runs={[SUMMARY]} />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", `/runs/${SUMMARY.id}`);
    // Started at 00:30 in London, which is still the day before in UTC.
    expect(link).toHaveTextContent(formatDayLabel("2026-07-15"));
    expect(link).toHaveTextContent("00:30");
    expect(link).toHaveTextContent("5 km · 28 min · 5:30 /km");
  });

  it("leaves out a distance the run does not have", () => {
    render(<PublishedRuns runs={[{ ...SUMMARY, distanceMeters: null }]} />);
    expect(screen.getByRole("link")).toHaveTextContent("28 min");
    expect(screen.queryByText(/km|—/)).not.toBeInTheDocument();
  });

  it("leaves out a distance too short to mean anything, and the pace with it", () => {
    render(<PublishedRuns runs={[{ ...SUMMARY, distanceMeters: 50 }]} />);
    expect(screen.getByRole("link")).toHaveTextContent("28 min");
    expect(screen.queryByText(/km|—/)).not.toBeInTheDocument();
  });

  it("tells no runs apart from runs that could not be read", () => {
    const { rerender } = render(<PublishedRuns runs={[]} />);
    expect(screen.getByText(/no runs are published/i)).toBeInTheDocument();
    rerender(<PublishedRuns runs={null} />);
    expect(screen.getByText(/can't be shown right now/i)).toBeInTheDocument();
    expect(screen.queryByText(/no runs are published/i)).not.toBeInTheDocument();
  });
});

describe("PublishedRunView", () => {
  it("shows the run's start time, stats, weather and laps", () => {
    render(<PublishedRunView result={{ status: "found", run: RUN, lapsLoaded: true }} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Running");
    expect(screen.getByText(/00:30/)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Activity totals" })).toHaveTextContent("5 km");
    expect(screen.getByRole("region", { name: "Weather" })).toHaveTextContent("11°C");
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expect(screen.queryByText(/can't be shown/i)).not.toBeInTheDocument();
  });

  it("still shows the run, and says so, when its laps could not be read", () => {
    render(
      <PublishedRunView
        result={{ status: "found", run: { ...RUN, laps: [] }, lapsLoaded: false }}
      />,
    );
    expect(screen.getByRole("region", { name: "Activity totals" })).toBeInTheDocument();
    expect(screen.getByText(/splits can't be shown right now/i)).toBeInTheDocument();
  });

  it("heads the page with the run's day and start time, and leads back to the list", () => {
    render(<PublishedRunView result={{ status: "found", run: RUN, lapsLoaded: true }} />);
    const banner = within(screen.getByRole("heading", { level: 1 }).closest("header")!);
    expect(banner.getByText(/00:30/)).toBeInTheDocument();
    expect(banner.getByRole("link", { name: "All runs" })).toBeInTheDocument();
    expect(banner.getByRole("button", { name: /light and dark/i })).toBeInTheDocument();
  });

  it("says a run that could not be read is unavailable", () => {
    render(<PublishedRunView result={{ status: "unavailable" }} />);
    expect(screen.getByText(/this run can't be shown right now/i)).toBeInTheDocument();
  });
});
