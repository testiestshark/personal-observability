import { describe, expect, it } from "vitest";

import { otherTheme, storedTheme } from "./theme";

describe("otherTheme", () => {
  it("leaves the device's scheme when nothing is chosen", () => {
    expect(otherTheme(undefined, true)).toBe("light");
    expect(otherTheme(undefined, false)).toBe("dark");
  });

  it("leaves the chosen theme, whatever the device prefers", () => {
    expect(otherTheme("light", true)).toBe("dark");
    expect(otherTheme("dark", false)).toBe("light");
  });
});

describe("storedTheme", () => {
  it("takes only a theme", () => {
    expect(storedTheme("light")).toBe("light");
    expect(storedTheme("dark")).toBe("dark");
    expect(storedTheme("blue")).toBeUndefined();
    expect(storedTheme(null)).toBeUndefined();
  });
});
