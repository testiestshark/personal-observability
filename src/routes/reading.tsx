import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";

import { FinishedBooks } from "@/components/finished-books";
import { WantToRead } from "@/components/want-to-read";
import { publicHead } from "@/lib/public-site/brand";
import { publicPageHeaders } from "@/lib/public-site/cache";
import { getFinishedBooks, getWantToRead } from "@/lib/public-site/published-reading.functions";

export const Route = createFileRoute("/reading")({
  loader: async () => {
    const [finished, wanted] = await Promise.all([getFinishedBooks(), getWantToRead()]);
    return { finished, wanted };
  },
  headers: ({ loaderData }) =>
    publicPageHeaders(loaderData?.finished != null && loaderData.wanted !== null),
  head: () =>
    publicHead("Every finished book, by year, and the books the owner wants to read.", "Reading"),
  component: PublicReading,
});

/** The public reading page. Anyone can open it, so it loads only from published views. */
function PublicReading() {
  const { finished, wanted } = Route.useLoaderData();

  return (
    <main className="public-site min-h-screen bg-background px-5 py-12 text-foreground">
      <div className="mx-auto w-full max-w-3xl">
        <Link
          to="/"
          className="mb-5 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          Home
        </Link>
        <h1 className="mb-8 font-display text-2xl leading-tight">Reading</h1>
        <FinishedBooks books={finished} />
        <WantToRead books={wanted} />
      </div>
    </main>
  );
}
