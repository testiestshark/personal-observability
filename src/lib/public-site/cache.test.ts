import { describe, expect, it } from "vitest";

import { homePageHeaders, publicPageHeaders } from "./cache";

describe("publicPageHeaders", () => {
  it("lets any cache keep a loaded page for five minutes", () => {
    expect(publicPageHeaders(true)).toEqual({ "Cache-Control": "public, max-age=300" });
  });

  it("does not keep a page whose data failed to load", () => {
    expect(publicPageHeaders(false)).toEqual({ "Cache-Control": "no-store" });
  });
});

describe("homePageHeaders", () => {
  it("tells the checker whether the published data was read, in the words it looks for", () => {
    expect(homePageHeaders(true)).toEqual({
      ...publicPageHeaders(true),
      "X-Published-Data": "read",
    });
    expect(homePageHeaders(false)).toEqual({
      ...publicPageHeaders(false),
      "X-Published-Data": "unavailable",
    });
  });
});
