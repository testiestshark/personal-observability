import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";

import { ThemeSwitch } from "@/components/theme-switch";
import { trackPointer } from "@/components/track-pointer";

/**
 * A public page below the home page: the way back, its title over the home page's contour
 * lines, and its content on the dotted band. It takes the home page's colours and buttons
 * (public-home.css) and adds its own layout (public-page.css); a route that shows one
 * loads both through `publicPageLinks`.
 */
export function PublicPage({
  back,
  eyebrow,
  title,
  children,
}: {
  back: { to: "/" | "/runs" | "/workouts"; label: string };
  eyebrow?: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="ph pp">
      <div className="ph-head" onPointerMove={trackPointer}>
        <div aria-hidden="true" className="ph-backdrop" />
        <header className="pp-top ph-wrap">
          <div className="pp-bar">
            <Link to={back.to} className="ph-latest pp-back">
              <ChevronLeft aria-hidden="true" />
              {back.label}
            </Link>
            <div className="ph-tools">
              <ThemeSwitch />
            </div>
          </div>
          {eyebrow ? <p className="ph-eyebrow">{eyebrow}</p> : null}
          <h1 className="pp-title">{title}</h1>
        </header>
      </div>
      <div className="ph-log" onPointerMove={trackPointer}>
        <div aria-hidden="true" className="ph-logdrop" />
        <div className="pp-body ph-wrap">{children}</div>
      </div>
    </main>
  );
}
