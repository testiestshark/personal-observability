import { createFileRoute, Link } from "@tanstack/react-router";

import { PublishedCalories } from "@/components/published-calories";
import { PublishedHealth } from "@/components/published-health";
import { PublishedSteps } from "@/components/published-steps";
import { publicPageHeaders } from "@/lib/public-site/cache";
import { getPublishedCalories } from "@/lib/public-site/published-calories.functions";
import { getPublishedHealth } from "@/lib/public-site/published-health.functions";
import { getPublishedSteps } from "@/lib/public-site/published-steps.functions";

export const Route = createFileRoute("/")({
  loader: async () => {
    const [steps, health, calories] = await Promise.all([
      getPublishedSteps(),
      getPublishedHealth(),
      getPublishedCalories(),
    ]);
    return { steps, health, calories };
  },
  headers: ({ loaderData }) =>
    publicPageHeaders(
      loaderData?.steps != null && loaderData.health != null && loaderData.calories != null,
    ),
  head: () => ({
    meta: [
      { title: "Personal Observability" },
      { name: "description", content: "A personal record of training, health and making." },
    ],
  }),
  component: PublicHome,
});

/** The public site. Anyone can open it, so it loads only from published views. */
function PublicHome() {
  const { steps, health, calories } = Route.useLoaderData();

  return (
    <main className="min-h-screen bg-background px-5 py-12 text-foreground">
      <div className="mx-auto w-full max-w-sm">
        <h1 className="font-display text-2xl leading-tight">Personal Observability</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          A personal record of training, health and making.
        </p>
        <PublishedSteps days={steps} />
        <PublishedHealth days={health} />
        <PublishedCalories days={calories} />
        <section aria-labelledby="published-runs" className="mt-10">
          <h2 id="published-runs" className="font-display text-xl leading-tight">
            Runs
          </h2>
          <Link
            to="/runs"
            className="mt-2 inline-block text-sm text-foreground underline underline-offset-4"
          >
            See every run
          </Link>
        </section>
        <section aria-labelledby="published-workouts" className="mt-10">
          <h2 id="published-workouts" className="font-display text-xl leading-tight">
            Workouts
          </h2>
          <Link
            to="/workouts"
            className="mt-2 inline-block text-sm text-foreground underline underline-offset-4"
          >
            See every workout
          </Link>
        </section>
      </div>
    </main>
  );
}
