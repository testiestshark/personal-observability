// `bun run goodreads:import <file.csv> [--live]`: take the Finish dates of past books from a
// Goodreads export. It mounts the file, read-only, into the worker's container, where
// scripts/goodreads/goodreads_sync.py does the work. See docs/integrations/GOODREADS.md.
import { spawnSync } from "node:child_process";
import { statSync } from "node:fs";
import { resolve } from "node:path";

import {
  importCommand,
  importEnvironment,
  parseImportArgs,
} from "../src/lib/local-dev/goodreads-import";

const request = parseImportArgs(process.argv.slice(2));
if (!request) {
  console.error("Usage: bun run goodreads:import <goodreads export .csv> [--live]");
  process.exit(1);
}
const file = resolve(request.file);
// Docker would create a folder in place of a missing file.
if (!statSync(file, { throwIfNoEntry: false })?.isFile()) {
  console.error(`There is no file at ${file}.`);
  process.exit(1);
}

const result = spawnSync("docker", importCommand(file, request.live), {
  stdio: "inherit",
  env: importEnvironment(process.env),
});
if (result.error) console.error("Docker could not be started. Is Docker Desktop running?");
process.exit(result.status ?? 1);
