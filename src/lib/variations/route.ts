import { notFound } from "@tanstack/react-router";

import { asOf, type SiteData } from "./site-data";
import { getSiteData } from "./site-data.functions";

export type VariationSearch = {
  at?: string | undefined;
  empty?: true | undefined;
  /** Variation 3 only: the fact whose history is open, so a history can be linked to. */
  open?: string | undefined;
};

/** `?at=2026-12-19T18:00` replays a moment; `?empty=1` shows the page with no data. */
export function variationSearch(search: Record<string, unknown>): VariationSearch {
  const at = search["at"];
  const empty = search["empty"];
  return {
    at: typeof at === "string" ? at : undefined,
    empty: empty === 1 || empty === "1" || empty === true ? true : undefined,
    open: typeof search["open"] === "string" ? search["open"] : undefined,
  };
}

/** The record as of the moment asked for. A production build has no such page. */
export async function loadVariation(search: VariationSearch): Promise<SiteData> {
  if (!import.meta.env.DEV) throw notFound();
  const data = await getSiteData({ data: { at: search.at, empty: search.empty } });
  if (!data) throw notFound();
  return asOf(data);
}

/** Where a visitor writes to. No address exists in the repository yet. */
export const CONTACT_HREF = "mailto:RHYS-PLEASE-SUPPLY@example.com";
export const CONTACT_LABEL = "[RHYS: contact address]";

export function variationHead(title: string, description: string, css: string, fonts: string) {
  return {
    meta: [{ title }, { name: "description", content: description }],
    links: [
      { rel: "stylesheet", href: fonts },
      { rel: "stylesheet", href: css },
    ],
  };
}
