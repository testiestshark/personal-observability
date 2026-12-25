import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Personal Observability" },
      { name: "description", content: "A personal record of training, health and making." },
    ],
  }),
  component: PublicHome,
});

/** Placeholder for the public site. Anyone can open it, so it loads no data. */
function PublicHome() {
  return (
    <main className="grid min-h-screen place-items-center bg-background px-5 py-12 text-foreground">
      <div className="w-full max-w-sm">
        <h1 className="font-display text-2xl leading-tight">Personal Observability</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          A personal record of training, health and making. Nothing is published here yet.
        </p>
      </div>
    </main>
  );
}
