import { SITE_NAME } from "@/lib/public-site/brand";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";

import { PageHeader } from "@/components/app-shell";
import { GarminActivityMetrics } from "@/components/garmin-activity-metrics";
import { StatGrid } from "@/components/stat-grid";
import { WorkoutBody } from "@/components/workout-body";
import { garminActivityHeader } from "@/lib/health/garmin-activity";
import {
  activityIdSchema,
  type FitnessActivityDetail,
  type GarminActivityDetail,
  getFitnessActivity,
  type HevyActivityDetail,
} from "@/lib/health/health.functions";
import { activityDetailKind, workoutHeader } from "@/lib/health/workout";

export const Route = createFileRoute("/me/activities/$id")({
  head: () => ({
    meta: [{ title: `Workout — ${SITE_NAME}` }],
  }),
  loader: async ({ params }) => {
    // A malformed id can never match a row; answer it as not found rather than
    // letting the server function's validation surface as an error page.
    if (!activityIdSchema.safeParse(params.id).success) throw notFound();
    const activity = await getFitnessActivity({ data: { id: params.id } });
    // RLS hides another account's rows, so "not yours" and "not there" are the
    // same answer, by design.
    if (!activity) throw notFound();
    return { activity };
  },
  component: ActivityDetail,
});

function ActivityDetail() {
  const { activity } = Route.useLoaderData();

  // The kind is the same rule the day view links by. The source check only
  // narrows the type: the lookup shapes the row by source.
  const kind = activityDetailKind(activity);
  if (kind === "hevy-strength" && activity.source === "hevy") {
    return <HevyWorkout activity={activity} />;
  }
  if (kind === "garmin-activity" && activity.source === "garmin") {
    return <GarminActivity activity={activity} />;
  }
  return <UnsupportedActivity activity={activity} />;
}

function BackToDay({ day }: { day: string }) {
  return (
    <Link
      to="/me"
      search={{ day }}
      className="mb-5 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
    >
      <ChevronLeft className="h-4 w-4" />
      Back to day
    </Link>
  );
}

function HevyWorkout({ activity }: { activity: HevyActivityDetail }) {
  const header = workoutHeader(activity);

  return (
    <>
      <BackToDay day={header.localDay} />
      <PageHeader eyebrow={`${header.dateLabel} · ${header.startTime}`} title={header.title} />
      <WorkoutBody workout={activity} />
    </>
  );
}

function GarminActivity({ activity }: { activity: GarminActivityDetail }) {
  const header = garminActivityHeader(activity);

  return (
    <>
      <BackToDay day={header.localDay} />
      <PageHeader eyebrow={`${header.dateLabel} · ${header.startTime}`} title={header.title} />
      <GarminActivityMetrics activity={activity} />
    </>
  );
}

function UnsupportedActivity({ activity }: { activity: FitnessActivityDetail }) {
  return (
    <>
      <BackToDay day={activity.localDay} />
      <div className="rounded-2xl border border-dashed border-border bg-muted/30 px-4 py-8 text-center text-xs text-muted-foreground">
        No detail view for this kind of activity yet
      </div>
    </>
  );
}
