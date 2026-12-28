import { createFileRoute } from "@tanstack/react-router";

import { LookHome } from "@/components/variations/home";
import { loadLook, lookHead, lookSearch } from "@/lib/variations/load";

import css from "./-looks.css?url";

/** The home page in variation 5, "Relief". Dev server only. */
export const Route = createFileRoute("/v/5")({
  validateSearch: lookSearch,
  loader: () => loadLook(),
  head: () => lookHead(5, "Relief", css),
  component: Page,
});

function Page() {
  const { log, reading } = Route.useLoaderData();
  const { day } = Route.useSearch();
  return <LookHome look={5} to="/v/5" log={log} reading={reading} wanted={day} />;
}
