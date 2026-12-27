import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { THEME_KEY } from "@/lib/theme/theme";

import { ThemeSwitch } from "./theme-switch";

// The test environment has no storage of its own.
beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  });
});

afterEach(() => {
  delete document.documentElement.dataset["theme"];
  vi.unstubAllGlobals();
});

describe("ThemeSwitch", () => {
  // The test setup's matchMedia matches nothing, so the device prefers light.
  it("changes the page to the other theme and remembers it", () => {
    render(<ThemeSwitch />);
    const button = screen.getByRole("button", { name: "Switch between light and dark" });

    fireEvent.click(button);
    expect(document.documentElement.dataset["theme"]).toBe("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");

    fireEvent.click(button);
    expect(document.documentElement.dataset["theme"]).toBe("light");
    expect(localStorage.getItem(THEME_KEY)).toBe("light");
  });
});
