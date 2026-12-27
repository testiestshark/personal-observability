/**
 * Draws every icon file from `public/favicon.svg`, the one source image (#219).
 *
 * The rasteriser is not a dependency of the app. To redraw the icons after changing
 * the SVG:
 *
 *   bun add --no-save @resvg/resvg-js
 *   bun scripts/icons/generate.ts
 *
 * The mark in the SVG is the outline of "f(r)" in STIX Two Text Italic (weight 500),
 * with a twentieth of an em added after the f to keep it off the bracket, centred on
 * its bounding box. It is one path, so no font is needed to draw it.
 */
import { readFileSync, writeFileSync } from "node:fs";

import { Resvg } from "@resvg/resvg-js";

const source = readFileSync("public/favicon.svg", "utf8");
const mark = /<path[^>]*\/>/.exec(source)?.[0];
const background = /<rect[^>]*fill="([^"]+)"/.exec(source)?.[1];
if (!mark || !background) throw new Error("public/favicon.svg has no mark or background");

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
  // Drawn with their own rounded corners, as the SVG is.
  ["favicon.png", 64, source],
  ["icon-192.png", 192, source],
  ["icon-512.png", 512, source],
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
