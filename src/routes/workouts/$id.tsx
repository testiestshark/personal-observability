import { createFileRoute, notFound } from "@tanstack/react-router";

import { PublicPage } from "@/components/public-page";
import { publicPageLinks } from "@/components/public-page-links";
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
  head: ({ loaderData }) => ({
    ...publicHead(
      "One strength workout: its exercises and sets.",
      loaderData ? workoutHeader(loaderData.workout).title : "Workout",
    ),
    links: publicPageLinks,
  }),
  component: PublicWorkout,
  notFoundComponent: WorkoutNotFound,
});

function WorkoutNotFound() {
  return (
    <PublicPage back={{ to: "/workouts", label: "All workouts" }} title="Workout not found">
      <p className="ph-note">There is no published workout here.</p>
    </PublicPage>
  );
}

/** One published workout, as the private page shows it but without the way into `/me`. */
function PublicWorkout() {
  const { workout } = Route.useLoaderData();
  const header = workoutHeader(workout);

  return (
    <PublicPage
      back={{ to: "/workouts", label: "All workouts" }}
      eyebrow={`${header.dateLabel} · ${header.startTime}`}
      title={header.title}
    >
      <WorkoutBody workout={workout} />
    </PublicPage>
  );
}
