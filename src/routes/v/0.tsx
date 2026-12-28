import { createFileRoute } from "@tanstack/react-router";

import { LookHome } from "@/components/variations/home";
import { loadLook, lookHead, lookSearch } from "@/lib/variations/load";

import css from "./-looks.css?url";

/** The home page in "Signal", as it was. Dev server only. */
export const Route = createFileRoute("/v/0")({
  validateSearch: lookSearch,
  loader: () => loadLook(),
  head: () => lookHead(0, "Signal", css),
  component: Page,
});

function Page() {
  const { log, reading } = Route.useLoaderData();
  const { day } = Route.useSearch();
  return <LookHome look={0} to="/v/0" log={log} reading={reading} wanted={day} />;
}
