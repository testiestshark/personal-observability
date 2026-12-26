import { createFileRoute, Link } from "@tanstack/react-router";

import { PublishedHealth } from "@/components/published-health";
import { PublishedSteps } from "@/components/published-steps";
import { publicPageHeaders } from "@/lib/public-site/cache";
import { getPublishedHealth } from "@/lib/public-site/published-health.functions";
import { getPublishedSteps } from "@/lib/public-site/published-steps.functions";

export const Route = createFileRoute("/")({
  loader: async () => {
    const [steps, health] = await Promise.all([getPublishedSteps(), getPublishedHealth()]);
    return { steps, health };
  },
  headers: ({ loaderData }) =>
    publicPageHeaders(loaderData?.steps != null && loaderData.health != null),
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
  const { steps, health } = Route.useLoaderData();

  return (
    <main className="min-h-screen bg-background px-5 py-12 text-foreground">
      <div className="mx-auto w-full max-w-sm">
        <h1 className="font-display text-2xl leading-tight">Personal Observability</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          A personal record of training, health and making.
        </p>
        <p className="mt-4 text-sm">
          <Link to="/runs" className="font-medium underline underline-offset-4">
            Runs
          </Link>
        </p>
        <PublishedSteps days={steps} />
        <PublishedHealth days={health} />
      </div>
    </main>
  );
}
