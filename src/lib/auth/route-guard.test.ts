import { describe, expect, it } from "vitest";

import { navItems } from "@/components/nav-items";

import { guardRedirect, homePath, isPublicPath, readsSession } from "./route-guard";

const PRIVATE_PATHS = [
  "/me",
  "/me/",
  "/me/activities/00000000-0000-4000-8000-000000000000",
  "/me/github/2026-12-01",
  "/me/insights",
  "/me/integrations",
  "/me/journal",
  "/me/settings",
  "/me/timeline",
  "/me/weight",
];

describe("guardRedirect", () => {
  it.each(PRIVATE_PATHS)("sends a signed-out visitor from %s to the login page", (path) => {
    expect(guardRedirect(path, false)).toBe("/login");
  });

  it.each(PRIVATE_PATHS)("lets the signed-in owner open %s", (path) => {
    expect(guardRedirect(path, true)).toBeNull();
  });

  it("opens the public page to everyone, signed in or not", () => {
    expect(guardRedirect("/", false)).toBeNull();
    expect(guardRedirect("/", true)).toBeNull();
  });

  it("shows the login page only to someone signed out", () => {
    expect(guardRedirect("/login", false)).toBeNull();
    expect(guardRedirect("/login", true)).toBe("/me");
  });

  // The router matches paths case-insensitively, so a rule that looked for a
  // "/me" prefix would leave "/ME/weight" open.
  it.each(["/ME/weight", "/Me", "/weight", "/mean", "/login/other", "//me", "/anything"])(
    "treats %s as private because it is not listed as public",
    (path) => {
      expect(guardRedirect(path, false)).toBe("/login");
    },
  );
});

describe("isPublicPath", () => {
  it("covers no page the private navigation links to", () => {
    expect(navItems.filter(({ to }) => isPublicPath(to))).toEqual([]);
  });
});

describe("homePath", () => {
  it("keeps the owner in the private app and a visitor on the public site", () => {
    expect(homePath("/me/weight")).toBe("/me");
    expect(homePath("/")).toBe("/");
  });
});

describe("readsSession", () => {
  it("never looks the user up on the public site, whose pages are cached for everyone", () => {
    expect(readsSession("/")).toBe(false);
  });

  it.each(["/login", "/me", "/me/weight", "/ME", "/anything"])(
    "looks the user up on %s",
    (path) => {
      expect(readsSession(path)).toBe(true);
    },
  );
});
