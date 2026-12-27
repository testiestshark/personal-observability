import { describe, expect, it } from "vitest";

import { dayWindow } from "./day-window";

describe("dayWindow", () => {
  it("ends at today when the viewed day is recent", () => {
    const days = dayWindow("2026-12-20", "2026-12-27");

    expect(days).toHaveLength(30);
    expect(days[0]).toBe("2026-12-27");
    expect(days.at(-1)).toBe("2026-11-28");
  });

  it("still covers the oldest recent day", () => {
    expect(dayWindow("2026-11-28", "2026-12-27")[0]).toBe("2026-12-27");
  });

  it("moves back to keep an older viewed day in the middle", () => {
    const days = dayWindow("2026-03-29", "2026-12-27");

    expect(days).toHaveLength(30);
    expect(days[0]).toBe("2026-04-12");
    expect(days).toContain("2026-03-29");
    expect(days.at(-1)).toBe("2026-03-14");
  });

  it("never runs past today", () => {
    expect(dayWindow("2026-11-27", "2026-12-27")[0]).toBe("2026-12-11");
    expect(dayWindow("2027-01-05", "2026-12-27")[0]).toBe("2026-12-27");
  });
});
