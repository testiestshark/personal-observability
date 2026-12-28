import { createFileRoute, Link, notFound } from "@tanstack/react-router";

/** A plain index of the redesign variations. Dev server only. */
export const Route = createFileRoute("/v/")({
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound();
  },
  head: () => ({ meta: [{ title: "Variations" }] }),
  component: VariationIndex,
});

const VARIATIONS = [
  { to: "/v/1", name: "1. The Builder", note: "Leads with the work; this site as the case study." },
  { to: "/v/2", name: "2. The Record", note: "One long history, with the data drawn along it." },
  { to: "/v/3", name: "3. Today", note: "A few sentences written from today's data." },
] as const;

const MOMENTS = [
  { label: "now", search: {} },
  { label: "a full day (19 Dec, 6pm)", search: { at: "2026-12-19T18:00" } },
  { label: "a rest day (Sat 5 Dec, 3pm)", search: { at: "2026-12-05T15:00" } },
  { label: "7am, nothing yet (Thu 24 Dec)", search: { at: "2026-12-24T07:00" } },
  { label: "no data at all", search: { empty: true } },
] as const;

function VariationIndex() {
  return (
    <main style={{ maxWidth: "40rem", margin: "0 auto", padding: "3rem 1.25rem", lineHeight: 1.6 }}>
      <h1 style={{ fontSize: "1.5rem", fontWeight: 600 }}>Variations</h1>
      <p>Local only. The live home page at / is unchanged.</p>
      <ul style={{ listStyle: "none", padding: 0, marginTop: "1.5rem" }}>
        {VARIATIONS.map((variation) => (
          <li key={variation.to} style={{ padding: "0.9rem 0", borderTop: "1px solid #8884" }}>
            <Link to={variation.to} style={{ fontWeight: 600, textDecoration: "underline" }}>
              {variation.name}
            </Link>
            <div>{variation.note}</div>
            <div style={{ fontSize: "0.9rem", marginTop: "0.25rem" }}>
              {MOMENTS.map((moment, index) => (
                <span key={moment.label}>
                  {index > 0 ? " · " : "As of: "}
                  <Link
                    to={variation.to}
                    search={moment.search}
                    style={{ textDecoration: "underline" }}
                  >
                    {moment.label}
                  </Link>
                </span>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
