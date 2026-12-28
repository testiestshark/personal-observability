import { createFileRoute, Link, notFound } from "@tanstack/react-router";

/** A plain index of the looks. Dev server only. */
export const Route = createFileRoute("/v/")({
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound();
  },
  head: () => ({ meta: [{ title: "Variations" }] }),
  component: VariationIndex,
});

const LOOKS = [
  {
    to: "/v/4",
    name: "4. Survey",
    note: "Contour and Grid together: lines that light up under the mouse, the sections as raised tiles, and the day's cards raised over a dotted sheet.",
  },
  {
    to: "/v/5",
    name: "5. Relief",
    note: "All three together: contour lines, a segmented bar, and the day's figures on a darker band whose top edge is the month's steps.",
  },
  {
    to: "/v/1",
    name: "1. Grid",
    note: "Dotted backdrop that lights up under the mouse; the sections as three tiles.",
  },
  {
    to: "/v/2",
    name: "2. Contour",
    note: "Contour-line backdrop; one segmented bar for the sections; buttons that press.",
  },
  {
    to: "/v/3",
    name: "3. Skyline",
    note: "The month's steps drawn behind the name; the sections as a numbered list.",
  },
  { to: "/v/0", name: "0. Signal", note: "The look the others start from, unchanged." },
] as const;

function VariationIndex() {
  return (
    <main style={{ maxWidth: "40rem", margin: "0 auto", padding: "3rem 1.25rem", lineHeight: 1.6 }}>
      <h1 style={{ fontSize: "1.5rem", fontWeight: 600 }}>Variations</h1>
      <p>
        Local only. Each is the home page at / with the same layout and data, in the Signal look
        with a different backdrop, section links and buttons. The switch at the top right of each
        changes between light and dark.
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
