// `bun run nutrition:token [--live]`: make a new token for the phone's nutrition Shortcut.
// The old one stops working at once. The token is shown here once and kept nowhere: the
// database holds only its hash. See docs/integrations/NUTRITION.md.
import {
  createNutritionToken,
  isLiveRequest,
  replaceTokenSql,
} from "../src/lib/local-dev/nutrition-token";
import { LocalError, runDatabaseSql } from "./local/steps";

function main() {
  const live = isLiveRequest(process.argv.slice(2));
  if (live === null) throw new LocalError("Usage: bun run nutrition:token [--live]");

  const { token, hash } = createNutritionToken();
  const output = runDatabaseSql(replaceTokenSql(hash), live, "replace the token");
  if (!/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/.test(output)) {
    throw new LocalError(
      "No published owner is set, so the token was not changed. See docs/ARCHITECTURE.md, The public site's read path.",
    );
  }

  console.log(`New ${live ? "hosted" : "local"} nutrition token. The old one no longer works.`);
  console.log("Copy it now, because it is not shown again:\n");
  console.log(`  ${token}\n`);
}

try {
  main();
} catch (error) {
  if (!(error instanceof LocalError)) throw error;
  console.error(`\x1b[31m${error.message}\x1b[0m`);
  process.exit(1);
}
