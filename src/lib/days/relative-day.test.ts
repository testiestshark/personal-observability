import { describe, expect, it } from "vitest";

import { relativeDayLabel } from "./relative-day";

describe("relativeDayLabel", () => {
  it("names today and yesterday", () => {
    expect(relativeDayLabel("2026-12-27", "2026-12-27")).toBe("Today");
    expect(relativeDayLabel("2026-12-26", "2026-12-27")).toBe("Yesterday");
  });

  it("counts days across a clock change and a year end", () => {
    // The clocks go back on 25 October 2026.
    expect(relativeDayLabel("2026-10-24", "2026-10-26")).toBe("2 days ago");
    expect(relativeDayLabel("2025-12-31", "2026-01-02")).toBe("2 days ago");
  });

  it("does not count forwards", () => {
    expect(relativeDayLabel("2026-12-28", "2026-12-27")).toBe("After today");
  });
});
