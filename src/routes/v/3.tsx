import { createFileRoute } from "@tanstack/react-router";

import { LookHome } from "@/components/variations/home";
import { loadLook, lookHead, lookSearch } from "@/lib/variations/load";

import css from "./-looks.css?url";

/** The home page in variation 3, "Skyline". Dev server only. */
export const Route = createFileRoute("/v/3")({
  validateSearch: lookSearch,
  loader: () => loadLook(),
  head: () => lookHead(3, "Skyline", css),
  component: Page,
});

function Page() {
  const { log, reading } = Route.useLoaderData();
  const { day } = Route.useSearch();
  return <LookHome look={3} to="/v/3" log={log} reading={reading} wanted={day} />;
}
