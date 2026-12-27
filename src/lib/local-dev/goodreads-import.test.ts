import { describe, expect, it } from "vitest";

import { importCommand, importEnvironment, parseImportArgs } from "./goodreads-import";

describe("parseImportArgs", () => {
  it("writes to the local database unless told otherwise", () => {
    expect(parseImportArgs(["a.csv"])).toEqual({ file: "a.csv", live: false });
    expect(parseImportArgs(["a.csv", "--live"])).toEqual({ file: "a.csv", live: true });
    expect(parseImportArgs(["--live", "a.csv"])).toEqual({ file: "a.csv", live: true });
  });

  it.each([[[]], [["--live"]], [["a.csv", "b.csv"]], [["a.csv", "--Live"]], [["--prod"]]])(
    "refuses %j",
    (args) => {
      expect(parseImportArgs(args)).toBeNull();
    },
  );
});

describe("importCommand", () => {
  it("uses the hosted settings only for a live import", () => {
    const local = importCommand("C:\\Down loads\\x.csv", false);
    expect(local).toContain(".env.local");
    expect(local.join(" ")).not.toMatch(/live|production/);

    const live = importCommand("C:\\Down loads\\x.csv", true);
    expect(live).toContain(".env.production");
    expect(live).toContain("docker-compose.goodreads.live.yml");
    expect(live).not.toContain(".env.local");
  });

  it("mounts the file read-only", () => {
    expect(importCommand("/tmp/x.csv", false)).toContain("/tmp/x.csv:/import/export.csv:ro");
  });
});

describe("importEnvironment", () => {
  it("drops the Supabase settings that would override the env file", () => {
    const env = { PATH: "/bin", SUPABASE_URL: "a", VITE_SUPABASE_URL: "b" };
    expect(importEnvironment(env)).toEqual({ PATH: "/bin" });
  });
});
