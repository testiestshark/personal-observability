import { createFileRoute } from "@tanstack/react-router";

import { PublishedCalories } from "@/components/published-calories";
import { PublishedSteps } from "@/components/published-steps";
import { publicPageHeaders } from "@/lib/public-site/cache";
import { getPublishedCalories } from "@/lib/public-site/published-calories.functions";
import { getPublishedSteps } from "@/lib/public-site/published-steps.functions";

export const Route = createFileRoute("/")({
  loader: async () => {
    const [steps, calories] = await Promise.all([getPublishedSteps(), getPublishedCalories()]);
    return { steps, calories };
  },
  headers: ({ loaderData }) =>
    publicPageHeaders(loaderData?.steps != null && loaderData.calories != null),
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
  const { steps, calories } = Route.useLoaderData();

  return (
    <main className="min-h-screen bg-background px-5 py-12 text-foreground">
      <div className="mx-auto w-full max-w-sm">
        <h1 className="font-display text-2xl leading-tight">Personal Observability</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          A personal record of training, health and making.
        </p>
        <PublishedSteps days={steps} />
        <PublishedCalories days={calories} />
      </div>
    </main>
  );
}
