import { Link } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";

import { searchFor } from "@/lib/days/day-window";
import { dayParts, formatLongDay } from "@/lib/public-site/public-days";
import { cn } from "@/lib/utils";

/** The two pages that show a day at a time: the public log and the private one. */
export type DayRoute = "/" | "/me";

/** One button of the strip. */
export type StripDay = {
  day: string;
  /** A dot under the date: a run or a workout that day. */
  marked: boolean;
  /** Drawn faintly: nothing to show for the day. */
  faint: boolean;
};

/**
 * The days as a row of buttons, newest at the right-hand end. `newest` is the day whose
 * address carries no day, which need not be among `days`.
 */
export function DayStrip({
  to,
  days,
  selected,
  newest,
}: {
  to: DayRoute;
  /** Newest first. */
  days: StripDay[];
  selected: string;
  newest: string;
}) {
  const list = useRef<HTMLOListElement>(null);
  const current = useRef<HTMLAnchorElement>(null);

  // Keep the selected day in view, moving only the strip and never the page.
  useEffect(() => {
    const strip = list.current;
    const button = current.current;
    if (!strip || !button) return;
    const stripBox = strip.getBoundingClientRect();
    const buttonBox = button.getBoundingClientRect();
    strip.scrollBy({
      left: buttonBox.left + buttonBox.width / 2 - (stripBox.left + stripBox.width / 2),
    });
  }, [selected]);

  return (
    <nav
      aria-label="Days"
      className="sticky top-0 z-10 border-y border-border bg-background/80 backdrop-blur-xl"
    >
      {/* Reversed, so the list starts scrolled to the newest day and reads left to right. */}
      <ol
        ref={list}
        className="hide-scrollbar mx-auto flex w-full max-w-5xl flex-row-reverse gap-1 overflow-x-auto px-5 py-3"
      >
        {days.map(({ day, marked, faint }) => {
          const isSelected = day === selected;
          const { weekday, dayOfMonth } = dayParts(day);
          return (
            <li key={day} className="shrink-0">
              <Link
                ref={isSelected ? current : undefined}
                to={to}
                search={searchFor(day, newest)}
                resetScroll={false}
                aria-current={isSelected ? "date" : undefined}
                aria-label={`${formatLongDay(day)}${marked ? ", trained" : ""}`}
                className={cn(
                  "flex w-11 flex-col items-center rounded-2xl py-2 transition-colors",
                  isSelected
                    ? "bg-foreground text-background"
                    : faint
                      ? "text-muted-foreground/60 hover:bg-muted"
                      : "text-foreground hover:bg-muted",
                )}
              >
                <span className="text-[11px] font-medium opacity-70">{weekday}</span>
                <span className="mt-0.5 text-base font-semibold tabular-nums">{dayOfMonth}</span>
                <span
                  className={cn(
                    "mt-1 size-1 rounded-full",
                    !marked ? "bg-transparent" : isSelected ? "bg-background" : "bg-primary",
                  )}
                />
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** A round button to the day before or after. Without a day to go to it is inert. */
export function StepLink({
  to,
  day,
  newest,
  label,
  icon: Icon,
}: {
  to: DayRoute;
  day: string | undefined;
  newest: string;
  label: string;
  icon: LucideIcon;
}) {
  const shape =
    "flex size-10 items-center justify-center rounded-full border border-border bg-card transition-colors";
  if (!day) {
    return (
      <span aria-hidden="true" className={cn(shape, "text-muted-foreground/40")}>
        <Icon className="size-4" />
      </span>
    );
  }
  return (
    <Link
      to={to}
      search={searchFor(day, newest)}
      resetScroll={false}
      aria-label={label}
      className={cn(shape, "hover:bg-muted")}
    >
      <Icon aria-hidden="true" className="size-4" />
    </Link>
  );
}

/** The selected day's heading: a line above it, the date, and the two step buttons. */
export function DayHeading({
  eyebrow,
  day,
  children,
}: {
  eyebrow: string;
  day: string;
  /** The step buttons. */
  children: ReactNode;
}) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-primary">{eyebrow}</p>
        <h2 className="mt-1 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
          <time dateTime={day}>{formatLongDay(day)}</time>
        </h2>
      </div>
      <div className="flex shrink-0 gap-2">{children}</div>
    </div>
  );
}

/** The grid a day's cards sit in: two columns on a phone, twelve on a wide screen. */
export const dayGridClass = "grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-12";

export function Card({
  title,
  icon: Icon,
  className,
  aside,
  children,
}: {
  title: string;
  icon: LucideIcon;
  className: string;
  /** Shown opposite the title, such as when the card's source last synced. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cn(
        "flex min-w-0 flex-col rounded-3xl border border-border bg-card p-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] sm:p-6",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={id} className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Icon aria-hidden="true" className="size-4 shrink-0" />
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** A card's headline number. Without a value it is a dash, which is not a 0. */
export function Figure({ value, unit }: { value: string | null; unit?: string | undefined }) {
  return (
    <p className="mt-3 text-3xl font-semibold tracking-[-0.03em] tabular-nums sm:text-4xl">
      {value === null ? (
        <span className="text-muted-foreground/50">—</span>
      ) : (
        <>
          {value}
          {unit ? (
            <>
              {" "}
              <span className="text-base font-medium tracking-normal text-muted-foreground">
                {unit}
              </span>
            </>
          ) : null}
        </>
      )}
    </p>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="mt-1 text-sm text-muted-foreground">{children}</p>;
}

/** When a card's source last synced, in red once the source is stale. */
export function SyncPill({ label, stale }: { label: string; stale: boolean }) {
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-1 text-[11px]",
        stale ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground",
      )}
    >
      {label}
    </span>
  );
}

/** A row of a card's list: a round badge, two lines of text, and a chevron when it links. */
export const rowClass = "group flex items-center gap-4 py-3";
export const rowBadgeClass =
  "flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground";
