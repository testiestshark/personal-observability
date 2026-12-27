import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { SITE_NAME } from "./brand";

/** Every page and shared component, which is everywhere a title or wordmark is written. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe("the site name", () => {
  it("is the only name the installed app carries", () => {
    const manifest = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8"));
    expect(manifest.name).toBe(SITE_NAME);
    expect(manifest.short_name).toBe(SITE_NAME);
  });

  it("gives the installed app a maskable icon of its own, which fills its square", () => {
    const manifest = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8"));
    const icons: Array<{ src: string; purpose: string }> = manifest.icons;
    const maskable = icons.filter((icon) => icon.purpose === "maskable").map((icon) => icon.src);
    const plain = icons.filter((icon) => icon.purpose === "any").map((icon) => icon.src);
    expect(maskable).toEqual(["/icon-512-maskable.png"]);
    expect(plain).not.toContain("/icon-512-maskable.png");
    for (const src of [...maskable, ...plain]) expect(existsSync(`public${src}`)).toBe(true);
  });

  it("leaves no page or component calling the site by the project's name", () => {
    const offenders = [...sourceFiles("src/routes"), ...sourceFiles("src/components")].filter(
      (path) => /observability/i.test(readFileSync(path, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
