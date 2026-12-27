import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

/** The parts of a source image that the icon script reads, and that both must share. */
function parts(file: string) {
  const svg = readFileSync(`public/${file}`, "utf8");
  return {
    title: /<title>([^<]*)<\/title>/.exec(svg)?.[1],
    background: /<rect[^>]*fill="([^"]+)"/.exec(svg)?.[1],
    ink: /<path[^>]*fill="([^"]+)"/.exec(svg)?.[1],
    marks: svg.match(/<path/g)?.length,
    outline: / d="([^"]+)"/.exec(svg)?.[1],
  };
}

describe("the icon's two source images", () => {
  const app = parts("icon.svg");
  const tab = parts("favicon.svg");

  it("are each one mark on one background, which is what the icon script reads", () => {
    for (const source of [app, tab]) {
      expect(source.marks).toBe(1);
      expect(source.background).toBeTruthy();
    }
  });

  it("are the same mark in the same colours", () => {
    expect(tab.title).toBe(app.title);
    expect(tab.background).toBe(app.background);
    expect(tab.ink).toBe(app.ink);
  });

  it("differ in the drawing, as the tab has a heavier cut of its own", () => {
    expect(tab.outline).not.toBe(app.outline);
  });
});
