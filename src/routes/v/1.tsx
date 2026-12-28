import { createFileRoute } from "@tanstack/react-router";

import { LookHome } from "@/components/variations/home";
import { loadLook, lookHead, lookSearch } from "@/lib/variations/load";

import css from "./-looks.css?url";

/** The home page in look 1, "Signal". Dev server only. */
export const Route = createFileRoute("/v/1")({
  validateSearch: lookSearch,
  loader: () => loadLook(),
  head: () => lookHead(1, "Signal", css),
  component: Page,
});

function Page() {
  const { log, reading } = Route.useLoaderData();
  const { day } = Route.useSearch();
  return <LookHome look={1} to="/v/1" log={log} reading={reading} wanted={day} />;
}
