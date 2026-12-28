import { createFileRoute, Link, notFound } from "@tanstack/react-router";

/** A plain index of the three looks. Dev server only. */
export const Route = createFileRoute("/v/")({
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound();
  },
  head: () => ({ meta: [{ title: "Variations" }] }),
  component: VariationIndex,
});

const LOOKS = [
  { to: "/v/1", name: "1. Signal", note: "The current page, sharpened: one orange accent." },
  { to: "/v/2", name: "2. Almanac", note: "Printed: serif figures, ruled columns, no boxes." },
  { to: "/v/3", name: "3. Track", note: "Scoreboard: condensed type, a colour for each measure." },
] as const;

function VariationIndex() {
  return (
    <main style={{ maxWidth: "40rem", margin: "0 auto", padding: "3rem 1.25rem", lineHeight: 1.6 }}>
      <h1 style={{ fontSize: "1.5rem", fontWeight: 600 }}>Variations</h1>
      <p>
        Local only. Each is the home page at / with the same layout and data, and a different look.
        The switch at the top right of each changes between light and dark.
      </p>
      <ul style={{ listStyle: "none", padding: 0, marginTop: "1.5rem" }}>
        {LOOKS.map((look) => (
          <li key={look.to} style={{ padding: "0.9rem 0", borderTop: "1px solid #8884" }}>
            <Link to={look.to} style={{ fontWeight: 600, textDecoration: "underline" }}>
              {look.name}
            </Link>
            <div>{look.note}</div>
          </li>
        ))}
      </ul>
    </main>
  );
}
