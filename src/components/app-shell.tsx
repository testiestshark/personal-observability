import { SITE_NAME } from "@/lib/public-site/brand";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { navItems } from "./nav-items";
import { ThemeSwitch } from "./theme-switch";

/** Wide enough for the day view's card grid; other pages are a narrower column. */
const WIDE = "max-w-5xl";
const NARROW = "max-w-3xl";

const sectionLinkClass =
  "rounded-full border border-border bg-card px-4 py-2 text-sm font-medium transition-colors hover:bg-muted data-[status=active]:border-foreground data-[status=active]:bg-foreground data-[status=active]:text-background";

/**
 * The private app's frame, in the public site's look: the owner's name over the page,
 * with the sections beside it on a wide screen and along the bottom on a phone. A
 * `wide` page lays out its own full-width content, as the public home page does.
 */
export function AppShell({ wide = false, children }: { wide?: boolean; children: ReactNode }) {
  return (
    <div className="min-h-screen w-full bg-background pb-28 text-foreground md:pb-16">
      <header
        className={cn(
          "mx-auto flex w-full flex-wrap items-end justify-between gap-x-8 gap-y-5 px-5 pt-10 pb-6 md:pt-16 md:pb-8",
          wide ? WIDE : NARROW,
        )}
      >
        <Link to="/me" className="text-3xl font-semibold tracking-[-0.04em] md:text-5xl">
          {SITE_NAME}
        </Link>
        <div className="flex items-center gap-2">
          <nav aria-label="Sections" className="hidden gap-2 md:flex">
            {navItems.map(({ to, label, exact }) => (
              <Link key={to} to={to} activeOptions={{ exact }} className={sectionLinkClass}>
                {label}
              </Link>
            ))}
          </nav>
          <ThemeSwitch />
        </div>
      </header>

      {wide ? (
        <main>{children}</main>
      ) : (
        <main className={cn("mx-auto w-full px-5", NARROW)}>{children}</main>
      )}

      {/* Mobile bottom navigation */}
      <nav
        aria-label="Sections"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/80 backdrop-blur-xl md:hidden"
      >
        {/* Column count follows navItems so adding a tab can't silently overflow.
            Inline style rather than a Tailwind class: `grid-cols-${n}` is built
            at runtime and would not survive Tailwind's static class scan. */}
        <ul
          className="grid"
          style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}
        >
          {navItems.map(({ to, label, icon: Icon, exact }) => (
            <li key={to} className="min-w-0">
              <Link
                to={to}
                activeOptions={{ exact }}
                aria-label={label}
                className="flex flex-col items-center gap-1 px-1 py-2.5 text-[11px] font-medium text-muted-foreground transition-colors data-[status=active]:text-primary"
              >
                <Icon className="h-5 w-5 shrink-0" strokeWidth={1.75} />
                <span className="w-full truncate text-center">{label}</span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="h-[env(safe-area-inset-bottom)]" />
      </nav>
    </div>
  );
}

const titleClass = "text-3xl font-semibold tracking-[-0.03em] text-foreground sm:text-4xl";

export function PageHeader({
  title,
  subtitle,
  eyebrow,
}: {
  title?: string;
  subtitle?: string;
  eyebrow?: string;
}) {
  // A page may carry just an eyebrow when a full title would only restate it. The
  // eyebrow is then the page's heading, and is drawn as one.
  const eyebrowIsHeading = !title;

  return (
    <header className="mb-7">
      {eyebrow ? (
        eyebrowIsHeading ? (
          <h1 className={titleClass}>{eyebrow}</h1>
        ) : (
          <p className="text-sm font-medium text-primary">{eyebrow}</p>
        )
      ) : null}
      {title ? <h1 className={cn("mt-1", titleClass)}>{title}</h1> : null}
      {subtitle ? <p className="mt-2 text-muted-foreground">{subtitle}</p> : null}
    </header>
  );
}

export function Placeholder({
  label,
  note,
  height = "h-28",
}: {
  label: string;
  note?: string;
  height?: string;
}) {
  return (
    <section className="rounded-3xl border border-dashed border-border bg-card p-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <h2 className="truncate text-sm font-medium text-foreground">{label}</h2>
        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] tracking-wide uppercase text-muted-foreground">
          Placeholder
        </span>
      </div>
      {note ? <p className="mt-1.5 text-xs text-muted-foreground">{note}</p> : null}
      <div
        className={`mt-3 ${height} rounded-lg bg-muted/60 grid place-items-center text-[11px] text-muted-foreground`}
      >
        No data yet
      </div>
    </section>
  );
}

export function PlaceholderRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border py-3 last:border-0">
      <span className="truncate text-sm text-foreground">{label}</span>
      <span className="shrink-0 text-xs text-muted-foreground">{value}</span>
    </div>
  );
}
