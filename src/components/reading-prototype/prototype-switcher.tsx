// PROTOTYPE for #249. Throwaway: not for main.
import { useEffect } from "react";

export type VariantKey = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "I" | "J";

// Rounds 1 and 2 (A to C, E to G) are marked round1: they open by URL but the bar skips them.
export const VARIANTS: { key: VariantKey; name: string; round1?: boolean }[] = [
  { key: "A", name: "As it is now", round1: true },
  { key: "B", name: "Dense grid, chart, tabs", round1: true },
  { key: "C", name: "Ledger by month", round1: true },
  { key: "D", name: "One shelf per year" },
  { key: "E", name: "Shelves split by month, with arrows", round1: true },
  { key: "F", name: "Latest year open, older years shelved", round1: true },
  { key: "G", name: "Small covers only, no scrolling", round1: true },
  { key: "H", name: "Home look: raised covers" },
  { key: "I", name: "Home look: a raised card per year" },
  { key: "J", name: "Home look: year strip and month charts" },
];

/** The floating bar that flips between variants. Left and right arrow keys work too. */
export function PrototypeSwitcher({
  current,
  onChange,
}: {
  current: VariantKey;
  onChange: (variant: VariantKey) => void;
}) {
  const ring = VARIANTS.filter((variant) => !variant.round1 || variant.key === current);
  const index = ring.findIndex((variant) => variant.key === current);
  const step = (by: number) => onChange(ring[(index + by + ring.length) % ring.length].key);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable]")) return;
      if (event.key === "ArrowLeft") step(-1);
      if (event.key === "ArrowRight") step(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!import.meta.env.DEV) return null;

  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-fuchsia-600 px-2 py-1.5 font-mono text-xs whitespace-nowrap text-white shadow-xl">
      <button type="button" onClick={() => step(-1)} className="px-2 py-1" aria-label="Previous">
        ←
      </button>
      <span>
        {current} ({ring[index].name})
      </span>
      <button type="button" onClick={() => step(1)} className="px-2 py-1" aria-label="Next">
        →
      </button>
    </div>
  );
}
