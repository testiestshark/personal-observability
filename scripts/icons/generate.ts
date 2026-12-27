/**
 * Draws every icon file from the two source images (#219).
 *
 * - `public/icon.svg` is the mark as the phone shows it: "f(r)" in STIX Two Text Italic
 *   (weight 500), with a twentieth of an em added after the f to keep it off the bracket.
 * - `public/favicon.svg` is a heavier cut for the browser tab, where the first one is
 *   too faint at 16px: the same setting at weight 700, and larger on its tile.
 *
 * Each is one path centred on its bounding box, so no font is needed to draw it.
 *
 * The rasteriser is a dev dependency: the app itself never loads it. To redraw the
 * icons after changing either SVG:
 *
 *   bun scripts/icons/generate.ts
 */
import { readFileSync, writeFileSync } from "node:fs";

import { Resvg } from "@resvg/resvg-js";

const appSource = readFileSync("public/icon.svg", "utf8");
const tabSource = readFileSync("public/favicon.svg", "utf8");
const mark = /<path[^>]*\/>/.exec(appSource)?.[0];
const background = /<rect[^>]*fill="([^"]+)"/.exec(appSource)?.[1];
if (!mark || !background) throw new Error("public/icon.svg has no mark or background");

/**
 * The mark on a square that reaches every edge, for platforms that cut their own shape
 * out of it. `scale` shrinks the mark about the centre to keep it inside that shape.
 */
function fullBleed(scale: number) {
  const offset = 32 * (1 - scale);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" fill="${background}"/>
  <g transform="translate(${offset} ${offset}) scale(${scale})">${mark}</g>
</svg>`;
}

const files: Array<[name: string, size: number, svg: string]> = [
  // The tab's fallback for browsers that do not take an SVG icon.
  ["favicon.png", 64, tabSource],
  // Drawn with their own rounded corners, as `icon.svg` is.
  ["icon-192.png", 192, appSource],
  ["icon-512.png", 512, appSource],
  // iOS rounds the corners itself, and paints transparent ones black.
  ["apple-touch-icon.png", 180, fullBleed(1)],
  // Android may crop to a circle 80% of the width, so the mark stays well inside it.
  ["icon-512-maskable.png", 512, fullBleed(0.74)],
];

for (const [name, size, svg] of files) {
  const png = new Resvg(svg, { fitTo: { mode: "width", value: size } }).render().asPng();
  writeFileSync(`public/${name}`, png);
  console.log(`public/${name} ${size}x${size}`);
}
