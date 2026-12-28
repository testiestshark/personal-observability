import { createFileRoute } from "@tanstack/react-router";

import { LookHome } from "@/components/variations/home";
import { loadLook, lookHead, lookSearch } from "@/lib/variations/load";

import css from "./-looks.css?url";

/** The home page in variation 4, "Survey". Dev server only. */
export const Route = createFileRoute("/v/4")({
  validateSearch: lookSearch,
  loader: () => loadLook(),
  head: () => lookHead(4, "Survey", css),
  component: Page,
});

function Page() {
  const { log, reading } = Route.useLoaderData();
  const { day } = Route.useSearch();
  return <LookHome look={4} to="/v/4" log={log} reading={reading} wanted={day} />;
}
