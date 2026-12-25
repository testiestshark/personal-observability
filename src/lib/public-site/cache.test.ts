import { describe, expect, it } from "vitest";

import { publicPageHeaders } from "./cache";

describe("publicPageHeaders", () => {
  it("lets any cache keep a loaded page for five minutes", () => {
    expect(publicPageHeaders(true)).toEqual({ "Cache-Control": "public, max-age=300" });
  });

  it("does not keep a page whose data failed to load", () => {
    expect(publicPageHeaders(false)).toEqual({ "Cache-Control": "no-store" });
  });
});
