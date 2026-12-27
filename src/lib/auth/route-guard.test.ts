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

const PUBLIC_SITE_PATHS = [
  "/",
  "/reading",
  "/runs",
  "/runs/00000000-0000-4000-8000-000000000000",
  "/workouts",
  "/workouts/00000000-0000-4000-8000-000000000000",
];

describe("guardRedirect", () => {
  it.each(PRIVATE_PATHS)("sends a signed-out visitor from %s to the login page", (path) => {
    expect(guardRedirect(path, false)).toBe("/login");
  });

  it.each(PRIVATE_PATHS)("lets the signed-in owner open %s", (path) => {
    expect(guardRedirect(path, true)).toBeNull();
  });

  it.each(PUBLIC_SITE_PATHS)("opens %s to everyone, signed in or not", (path) => {
    expect(guardRedirect(path, false)).toBeNull();
    expect(guardRedirect(path, true)).toBeNull();
  });

  it("shows the login page only to someone signed out", () => {
    expect(guardRedirect("/login", false)).toBeNull();
    expect(guardRedirect("/login", true)).toBe("/me");
  });

  // The router matches paths case-insensitively, so a rule that looked for a
  // "/me" prefix would leave "/ME/weight" open.
  it.each([
    "/ME/weight",
    "/Me",
    "/weight",
    "/mean",
    "/login/other",
    "//me",
    "/anything",
    "/runs/one/edit",
    "/runs//me",
    "/me/runs/one",
    "/runsother",
    "/reading/one",
    "/me/reading",
    "/workouts/",
    "/workouts/one/edit",
    "/workouts//me",
    "/me/workouts/one",
    "/workoutsother",
  ])("treats %s as private because it is not listed as public", (path) => {
    expect(guardRedirect(path, false)).toBe("/login");
  });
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
    expect(homePath("/runs/one")).toBe("/");
    expect(homePath("/workouts/one")).toBe("/");
  });
});

describe("readsSession", () => {
  it.each(PUBLIC_SITE_PATHS)("never looks the user up on %s, which is cached for all", (path) => {
    expect(readsSession(path)).toBe(false);
  });

  it.each(["/login", "/me", "/me/weight", "/ME", "/anything"])(
    "looks the user up on %s",
    (path) => {
      expect(readsSession(path)).toBe(true);
    },
  );
});
