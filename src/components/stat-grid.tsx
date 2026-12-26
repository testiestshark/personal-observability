/** Labelled figures in a card, two or four to a row. */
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
      className="grid grid-cols-2 gap-3 rounded-2xl border border-border bg-card p-4 md:grid-cols-4 md:p-5"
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
