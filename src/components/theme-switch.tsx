import { Moon, Sun } from "lucide-react";

import { otherTheme, storedTheme, THEME_KEY } from "@/lib/theme/theme";

function switchTheme() {
  const root = document.documentElement;
  const next = otherTheme(
    storedTheme(root.dataset["theme"]),
    window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  root.dataset["theme"] = next;
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // Storage is blocked: the choice lasts until the page is left.
  }
}

/**
 * A round button that changes the page between light and dark, and keeps the choice
 * in this browser. Which icon shows is decided by the stylesheet, not by state, so the
 * button is right on first paint whatever theme was chosen before.
 */
export function ThemeSwitch() {
  return (
    <button
      type="button"
      onClick={switchTheme}
      aria-label="Switch between light and dark"
      className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-card transition-colors hover:bg-muted"
    >
      <Moon aria-hidden="true" className="size-4 dark:hidden" />
      <Sun aria-hidden="true" className="hidden size-4 dark:block" />
    </button>
  );
}
