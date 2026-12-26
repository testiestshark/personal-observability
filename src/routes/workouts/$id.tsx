import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";

import { PageHeader } from "@/components/app-shell";
import { WorkoutBody } from "@/components/workout-body";
import { workoutHeader } from "@/lib/health/workout";
import { publicHead } from "@/lib/public-site/brand";
import { publicPageHeaders } from "@/lib/public-site/cache";
import { workoutIdSchema } from "@/lib/public-site/published-workouts";
import { getPublishedWorkout } from "@/lib/public-site/published-workouts.functions";

export const Route = createFileRoute("/workouts/$id")({
  loader: async ({ params }) => {
    // A malformed id can never match a workout, so it is not found rather than an error.
    if (!workoutIdSchema.safeParse(params.id).success) throw notFound();
    const workout = await getPublishedWorkout({ data: { id: params.id } });
    if (!workout) throw notFound();
    return { workout };
  },
  headers: ({ loaderData }) => publicPageHeaders(loaderData != null),
  head: ({ loaderData }) =>
    publicHead(
      "One strength workout: its exercises and sets.",
      loaderData ? workoutHeader(loaderData.workout).title : "Workout",
    ),
  component: PublicWorkout,
});

/** One published workout, as the private page shows it but without the way into `/me`. */
function PublicWorkout() {
  const { workout } = Route.useLoaderData();
  const header = workoutHeader(workout);

  return (
    <main className="public-site min-h-screen bg-background px-5 py-12 text-foreground">
      <div className="mx-auto w-full max-w-xl">
        <Link
          to="/workouts"
          className="mb-5 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          All workouts
        </Link>
        <PageHeader eyebrow={`${header.dateLabel} · ${header.startTime}`} title={header.title} />
        <WorkoutBody workout={workout} />
      </div>
    </main>
  );
}
