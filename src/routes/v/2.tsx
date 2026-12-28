import { createFileRoute } from "@tanstack/react-router";

import { LookHome } from "@/components/variations/home";
import { loadLook, lookHead, lookSearch } from "@/lib/variations/load";

import css from "./-looks.css?url";

/** The home page in look 2, "Almanac". Dev server only. */
export const Route = createFileRoute("/v/2")({
  validateSearch: lookSearch,
  loader: () => loadLook(),
  head: () => lookHead(2, "Almanac", css),
  component: Page,
});

function Page() {
  const { log, reading } = Route.useLoaderData();
  const { day } = Route.useSearch();
  return <LookHome look={2} to="/v/2" log={log} reading={reading} wanted={day} />;
}
