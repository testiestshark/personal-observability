// PROTOTYPE for #249: four variants of /reading, switchable with ?variant=A|B|C|D and the
// floating bar. A is the page as it is on main. Throwaway: this branch is not for merging.
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";

import homeLookCss from "@/components/reading-prototype/home-look.css?url";
import homeCss from "@/components/public-home.css?url";
import { FinishedBooks } from "@/components/finished-books";
import { VariantH, VariantI, VariantJ } from "@/components/reading-prototype/home-look";
import {
  PrototypeSwitcher,
  VARIANTS,
  type VariantKey,
} from "@/components/reading-prototype/prototype-switcher";
import { VariantB } from "@/components/reading-prototype/variant-b";
import { VariantC } from "@/components/reading-prototype/variant-c";
import { VariantD } from "@/components/reading-prototype/variant-d";
import { VariantE } from "@/components/reading-prototype/variant-e";
import { VariantF } from "@/components/reading-prototype/variant-f";
import { VariantG } from "@/components/reading-prototype/variant-g";
import { WantToRead } from "@/components/want-to-read";
import { publicHead } from "@/lib/public-site/brand";
import { publicPageHeaders } from "@/lib/public-site/cache";
import {
  getCurrentlyReading,
  getFinishedBooks,
  getWantToRead,
} from "@/lib/public-site/published-reading.functions";

export const Route = createFileRoute("/reading")({
  validateSearch: (search: Record<string, unknown>): { variant?: VariantKey | undefined } => ({
    variant: VARIANTS.find((variant) => variant.key === search.variant)?.key,
  }),
  loader: async () => {
    const [finished, wanted, current] = await Promise.all([
      getFinishedBooks(),
      getWantToRead(),
      getCurrentlyReading(),
    ]);
    return { finished, wanted, current };
  },
  headers: ({ loaderData }) =>
    publicPageHeaders(loaderData?.finished != null && loaderData.wanted !== null),
  head: () => ({
    ...publicHead("Every finished book, by year, and the books the owner wants to read.", "Reading"),
    links: [
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&display=swap",
      },
      { rel: "stylesheet", href: homeCss },
      { rel: "stylesheet", href: homeLookCss },
    ],
  }),
  component: PublicReading,
});

function PublicReading() {
  const { finished, wanted, current } = Route.useLoaderData();
  const { variant = "D" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const data = { current, finished: finished ?? [], wanted: wanted ?? [] };

  return (
    <>
      {variant === "A" && (
        <main className="min-h-screen bg-background px-5 py-12 text-foreground">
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
      )}
      {variant === "B" && <VariantB {...data} />}
      {variant === "C" && <VariantC {...data} />}
      {variant === "D" && <VariantD {...data} />}
      {variant === "E" && <VariantE {...data} />}
      {variant === "F" && <VariantF {...data} />}
      {variant === "G" && <VariantG {...data} />}
      {variant === "H" && <VariantH {...data} />}
      {variant === "I" && <VariantI {...data} />}
      {variant === "J" && <VariantJ {...data} />}
      <PrototypeSwitcher
        current={variant}
        onChange={(next) => void navigate({ search: { variant: next }, replace: true })}
      />
    </>
  );
}
