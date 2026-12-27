import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import { createNutritionToken, parseLiveFlag, replaceTokenSql } from "./nutrition-token";

describe("createNutritionToken", () => {
  it("makes a new 256-bit token each time, safe to paste into a header", () => {
    const tokens = Array.from({ length: 20 }, () => createNutritionToken().token);

    expect(new Set(tokens).size).toBe(20);
    for (const token of tokens) expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("hashes the token the way the database does: SHA-256 of its text", () => {
    const { token, hash } = createNutritionToken();

    expect(hash).toBe(createHash("sha256").update(token, "utf8").digest("hex"));
  });
});

describe("replaceTokenSql", () => {
  it("carries the hash and never the token", () => {
    const { token, hash } = createNutritionToken();

    expect(replaceTokenSql(hash)).toContain(hash);
    expect(replaceTokenSql(hash)).not.toContain(token);
  });

  it("refuses anything but a hash, because it is written into SQL", () => {
    expect(() => replaceTokenSql("'); drop table x; --")).toThrow();
    expect(() => replaceTokenSql(createNutritionToken().token)).toThrow();
  });
});

describe("parseLiveFlag", () => {
  it("is local unless --live is given, and refuses anything else", () => {
    expect(parseLiveFlag([])).toBe(false);
    expect(parseLiveFlag(["--live"])).toBe(true);
    expect(parseLiveFlag(["--Live"])).toBeNull();
    expect(parseLiveFlag(["--live", "x"])).toBeNull();
  });
});
