// `bun run backup:key [--live]`: make the key pair for the weekly backup. The database is given
// the public key. The private key is shown here once, for the owner's password manager, and is
// kept nowhere else. See docs/BACKUP.md.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { KEY_PARAMETERS, gitGpgPath, replaceBackupKeySql } from "../src/lib/local-dev/backup-key";
import { parseLiveFlag } from "../src/lib/local-dev/nutrition-token";
import { LocalError, runDatabaseSql } from "./local/steps";

function findGpg(): string {
  if (spawnSync("gpg", ["--version"]).status === 0) return "gpg";
  const execPath = spawnSync("git", ["--exec-path"], { encoding: "utf8" }).stdout ?? "";
  const bundled = gitGpgPath(execPath);
  if (bundled && existsSync(bundled)) return bundled;
  throw new LocalError(
    "gpg was not found. It comes with Git for Windows; elsewhere, install GnuPG.",
  );
}

/** A new key pair. gpg needs a folder to work in, which is deleted before this returns. */
function createKeyPair(): { publicKey: Uint8Array; privateKey: string } {
  const gpg = findGpg();
  const folder = mkdtempSync(join(tmpdir(), "po-backup-key-"));
  // Run from the folder and name it ".", because Git's gpg cannot read a Windows path.
  const inFolder = (command: string, args: string[], input?: string) =>
    spawnSync(command, ["--homedir", ".", ...args], { cwd: folder, input });
  const run = (args: string[], input?: string) => {
    const result = inFolder(gpg, ["--batch", ...args], input);
    if (result.status !== 0) throw new LocalError("gpg could not make the key pair.");
    return result.stdout;
  };

  // Ctrl+C then stops gpg but not this script, which still has the folder to delete.
  const ignore = () => {};
  process.on("SIGINT", ignore);
  try {
    run(["--generate-key"], KEY_PARAMETERS);
    return {
      publicKey: run(["--export"]),
      privateKey: run(["--armor", "--export-secret-keys"]).toString("utf8"),
    };
  } finally {
    // gpg leaves an agent running that holds the folder open.
    inFolder(gpg === "gpg" ? "gpgconf" : join(dirname(gpg), "gpgconf.exe"), ["--kill", "all"]);
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    process.off("SIGINT", ignore);
  }
}

function main() {
  const live = parseLiveFlag(process.argv.slice(2));
  if (live === null) throw new LocalError("Usage: bun run backup:key [--live]");
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new LocalError(
      "Run this in your own terminal. It shows a private key, which must not end up in a file, a log or an agent's session.",
    );
  }

  const database = live ? "hosted" : "local";
  const { publicKey, privateKey } = createKeyPair();
  console.log("The private key. Without it no backup can be opened, and it is not shown again.");
  console.log("Save all of it in your password manager, with the BEGIN and END lines:\n");
  console.log(privateKey);
  console.log("Keep any earlier private key too: backups already made still need it.\n");
  if (prompt(`Type "saved" once it is saved, to use it for the ${database} backups:`) !== "saved") {
    throw new LocalError(`Stopped. The ${database} database was not changed, so discard this key.`);
  }

  const output = runDatabaseSql(replaceBackupKeySql(publicKey), live, "set the backup key");
  if (!output.includes("backup_key_set")) throw new LocalError("The backup key was not set.");
  console.log(`Done. The next ${database} backup uses this key. Now clear this terminal.`);
}

try {
  main();
} catch (error) {
  if (!(error instanceof LocalError)) throw error;
  console.error(`\x1b[31m${error.message}\x1b[0m`);
  process.exit(1);
}
