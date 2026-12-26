// How long a device stays signed in, and what signing out ends. Runs the real
// Supabase client against a stand-in auth server and a cookie jar that, like a
// browser, drops cookies when they expire.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type CookieOptions = {
  maxAge?: number;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: string;
  path?: string;
};

class Device {
  private jar = new Map<string, { value: string; expiresAt: number; options: CookieOptions }>();

  set(name: string, value: string, options: CookieOptions) {
    const expiresAt = Date.now() + (options.maxAge ?? Infinity) * 1000;
    this.jar.set(name, { value, expiresAt, options });
  }

  private live() {
    return [...this.jar].filter(([, cookie]) => cookie.expiresAt > Date.now());
  }

  cookies() {
    return Object.fromEntries(this.live().map(([name, { value }]) => [name, value]));
  }

  cookieOptions() {
    return this.live().map(([, { options }]) => options);
  }
}

const request = vi.hoisted(() => ({ device: null as unknown }));
const currentDevice = () => request.device as Device;

vi.mock("@tanstack/react-start/server", () => ({
  getCookies: () => currentDevice().cookies(),
  setCookie: (name: string, value: string, options: CookieOptions) =>
    currentDevice().set(name, value, options),
  setResponseHeader: () => {},
}));

import { endSession } from "./end-session";
import { createSupabaseRequestClient } from "./supabase-request.server";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const USER = { id: "owner", email: "me@example.com" };

/** Hourly access tokens and refresh tokens with no expiry of their own, as Supabase has. */
class AuthServer {
  private sessions = new Set<string>();
  private issued = 0;
  logoutFails = false;
  user: object = USER;

  private grant(session: string) {
    return Response.json({
      access_token: `${session}.${++this.issued}`,
      refresh_token: session,
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: this.user,
    });
  }

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input);
    const bearer = new Headers(init?.headers).get("Authorization")?.replace("Bearer ", "");
    const session = bearer?.split(".")[0] ?? "";

    if (url.pathname === "/auth/v1/token") {
      if (url.searchParams.get("grant_type") === "password") {
        const started = `session-${++this.issued}`;
        this.sessions.add(started);
        return this.grant(started);
      }
      const { refresh_token } = JSON.parse(String(init?.body)) as { refresh_token: string };
      if (this.sessions.has(refresh_token)) return this.grant(refresh_token);
      return Response.json({ code: "refresh_token_not_found", message: "gone" }, { status: 400 });
    }
    if (url.pathname === "/auth/v1/user" || url.pathname === "/auth/v1/logout") {
      if (!this.sessions.has(session)) {
        return Response.json({ code: "session_not_found", message: "gone" }, { status: 403 });
      }
      if (url.pathname === "/auth/v1/user") return Response.json(this.user);
      if (this.logoutFails) return Response.json({ message: "broken" }, { status: 500 });
      if (url.searchParams.get("scope") === "local") this.sessions.delete(session);
      else this.sessions.clear();
      return new Response(null, { status: 204 });
    }
    throw new Error(`Unexpected request to ${url.href}`);
  };
}

let server: AuthServer;

/** A new request from this device, with its own client as the app builds one. */
function requestFrom(device: Device) {
  request.device = device;
  return createSupabaseRequestClient();
}

async function signedInDevice() {
  const device = new Device();
  const { error } = await requestFrom(device).auth.signInWithPassword({
    email: USER.email,
    password: "12345678",
  });
  expect(error).toBeNull();
  return device;
}

async function isSignedIn(device: Device) {
  const { data } = await requestFrom(device).auth.getUser();
  return data.user !== null;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T12:00:00Z") });
  vi.stubEnv("SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  server = new AuthServer();
  vi.stubGlobal("fetch", server.fetch);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("how long a device stays signed in", () => {
  it("still knows the owner just under 30 days after they signed in", async () => {
    const device = await signedInDevice();
    vi.advanceTimersByTime(30 * DAY - HOUR);
    expect(await isSignedIn(device)).toBe(true);
  });

  it("asks for a sign-in once 30 days pass without use", async () => {
    const device = await signedInDevice();
    vi.advanceTimersByTime(30 * DAY);
    expect(await isSignedIn(device)).toBe(false);
  });

  it("starts the 30 days again when the device is used", async () => {
    const device = await signedInDevice();
    vi.advanceTimersByTime(29 * DAY);
    expect(await isSignedIn(device)).toBe(true);
    vi.advanceTimersByTime(29 * DAY);
    expect(await isSignedIn(device)).toBe(true);
    vi.advanceTimersByTime(30 * DAY);
    expect(await isSignedIn(device)).toBe(false);
  });
});

// A long session is split over several cookies, and Supabase rewrites only the ones
// whose value changed. A part left behind would expire and take the session with it.
it("starts the 30 days again for every part of a session split over cookies", async () => {
  server.user = { ...USER, user_metadata: { padding: "x".repeat(4000) } };
  const device = await signedInDevice();
  expect(Object.keys(device.cookies()).length).toBeGreaterThan(1);

  vi.advanceTimersByTime(29 * DAY);
  expect(await isSignedIn(device)).toBe(true);
  vi.advanceTimersByTime(29 * DAY);
  expect(await isSignedIn(device)).toBe(true);
});

describe("session cookies", () => {
  it("are kept from scripts and plain HTTP on the hosted site", async () => {
    const options = (await signedInDevice()).cookieOptions();
    expect(options).not.toHaveLength(0);
    for (const option of options) {
      expect(option).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", path: "/" });
    }
  });

  // A phone opens `bun run local` at http://192.168.x.x, where browsers refuse
  // Secure cookies.
  it("drop only the HTTPS requirement against local Supabase", async () => {
    vi.stubEnv("SUPABASE_URL", "http://127.0.0.1:54321");
    const options = (await signedInDevice()).cookieOptions();
    expect(options).not.toHaveLength(0);
    for (const option of options) {
      expect(option).toMatchObject({ httpOnly: true, secure: false, sameSite: "lax", path: "/" });
    }
  });
});

describe("signing out", () => {
  it("ends only this device's session", async () => {
    const laptop = await signedInDevice();
    const phone = await signedInDevice();

    expect(await endSession(requestFrom(laptop), "this-device")).toEqual({ error: null });

    expect(laptop.cookies()).toEqual({});
    expect(await isSignedIn(phone)).toBe(true);
  });

  it("ends every device's session when asked to sign out everywhere", async () => {
    const laptop = await signedInDevice();
    const phone = await signedInDevice();

    expect(await endSession(requestFrom(laptop), "everywhere")).toEqual({ error: null });

    expect(laptop.cookies()).toEqual({});
    expect(await isSignedIn(phone)).toBe(false);
  });

  it("reports a failure to sign out everywhere instead of passing it off as done", async () => {
    const laptop = await signedInDevice();
    server.logoutFails = true;
    const { error } = await endSession(requestFrom(laptop), "everywhere");
    expect(error).toContain("may still be signed in");
  });

  // Supabase answers 403 to a session that has already ended, and its client
  // treats that as success, though it ends none of the others.
  it("does not claim to have signed out everywhere from a session that already ended", async () => {
    const laptop = await signedInDevice();
    const phone = await signedInDevice();
    await endSession(requestFrom(laptop), "everywhere");
    const tablet = await signedInDevice();

    const { error } = await endSession(requestFrom(phone), "everywhere");

    expect(error).toContain("may still be signed in");
    expect(await isSignedIn(tablet)).toBe(true);
  });
});
