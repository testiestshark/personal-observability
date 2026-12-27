// `bun run goodreads:import <file.csv> [--live]` � take the Finish dates of past books from a
// Goodreads export. It mounts the file, read-only, into the worker's container, where
// scripts/goodreads/goodreads_sync.py does the work. See docs/integrations/GOODREADS.md.
import { spawnSync } from "node:child_process";
import { statSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const live = args.includes("--live");
const files = args.filter((arg) => arg !== "--live");
const [file] = files;

if (files.length !== 1 || !file || file.startsWith("-")) {
  console.error("Usage: bun run goodreads:import <goodreads export .csv> [--live]");
  process.exit(1);
}
// Docker would create a folder in place of a missing file.
if (!statSync(file, { throwIfNoEntry: false })?.isFile()) {
  console.error(`There is no file at ${resolve(file)}.`);
  process.exit(1);
}

const compose = live ? ["--env-file", ".env.production"] : ["--env-file", ".env.local"];
compose.push("-f", "docker-compose.goodreads.yml");
if (live) compose.push("-f", "docker-compose.goodreads.live.yml");

const result = spawnSync(
  "docker",
  [
    "compose",
    ...compose,
    // Built each time, so the container never runs older code than this checkout. Cached.
    ...["run", "--rm", "--build", "-v", `${resolve(file)}:/import/export.csv:ro`],
    ...["goodreads-sync", "import", "/import/export.csv"],
  ],
  { stdio: "inherit" },
);
if (result.error) console.error("Docker could not be started. Is Docker Desktop running?");
process.exit(result.status ?? 1);
