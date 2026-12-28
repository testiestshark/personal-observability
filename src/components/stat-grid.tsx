/**
 * Labelled figures in a card, two or four to a row. `data-surface` marks a card for the
 * public pages, which draw it their own way (public-page.css).
 */
export function StatGrid({
  label,
  tiles,
}: {
  label: string;
  tiles: { label: string; value: string }[];
}) {
  return (
    <section
      aria-label={label}
      data-surface=""
      className="grid grid-cols-2 gap-3 rounded-3xl border border-border bg-card p-5 md:grid-cols-4 md:p-6"
    >
      {tiles.map((tile) => (
        <div key={tile.label} className="min-w-0">
          <p className="truncate text-[11px] text-muted-foreground">{tile.label}</p>
          <p className="mt-1 truncate font-display text-xl text-foreground md:text-2xl">
            {tile.value}
          </p>
        </div>
      ))}
    </section>
  );
}
