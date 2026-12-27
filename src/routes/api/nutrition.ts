import { createFileRoute } from "@tanstack/react-router";

// The one address that takes data from outside with nobody signed in: the owner's phone sends
// its nutrition totals here with a secret token (ADR 0003). It has no page.
export const Route = createFileRoute("/api/nutrition")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { receiveNutrition } = await import("@/lib/nutrition/receive-nutrition.server");
        return receiveNutrition(request);
      },
    },
  },
});
