// Signing in with and without an authenticator, and setting one up. Runs the real
// Supabase client against a stand-in auth server, one new client per request.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AuthServer, Device, OWNER, RIGHT_CODE, type CookieOptions } from "@/test/auth-server";

const request = vi.hoisted(() => ({ device: null as unknown }));
const currentDevice = () => request.device as Device;

vi.mock("@tanstack/react-start/server", () => ({
  getCookies: () => currentDevice().cookies(),
  setCookie: (name: string, value: string, options: CookieOptions) =>
    currentDevice().set(name, value, options),
  setResponseHeader: () => {},
}));

import { confirmAuthenticatorSetup, finishSignIn, startAuthenticatorSetup } from "./authenticator";
import { endSession } from "./end-session";
import { readSignInState, signInWithPassword } from "./sign-in-state";
import { createSupabaseRequestClient } from "./supabase-request.server";

let server: AuthServer;

function requestFrom(device: Device) {
  request.device = device;
  return createSupabaseRequestClient();
}

const enterPassword = (device: Device) =>
  signInWithPassword(requestFrom(device), { email: OWNER.email, password: "12345678" });

const stepOf = async (device: Device) => (await readSignInState(requestFrom(device))).step;

async function deviceWithPassword() {
  const device = new Device();
  await enterPassword(device);
  return device;
}

/** A device that has just set up the account's authenticator. */
async function deviceThatSetItUp() {
  const device = await deviceWithPassword();
  await startAuthenticatorSetup(requestFrom(device));
  const result = await confirmAuthenticatorSetup(requestFrom(device), RIGHT_CODE);
  expect(result).toEqual({ error: null });
  return device;
}

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  server = new AuthServer();
  vi.stubGlobal("fetch", server.fetch);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("signing in", () => {
  it("needs only the password on an account with no authenticator", async () => {
    const device = new Device();
    expect(await stepOf(device)).toBe("signed-out");
    expect(await enterPassword(device)).toEqual({ error: null, needsCode: false });
    expect(await stepOf(device)).toBe("signed-in");
  });

  it("needs the code as well once an authenticator is set up", async () => {
    await deviceThatSetItUp();
    const phone = new Device();

    expect(await enterPassword(phone)).toEqual({ error: null, needsCode: true });
    expect(await stepOf(phone)).toBe("needs-code");

    expect(await finishSignIn(requestFrom(phone), RIGHT_CODE)).toEqual({ error: null });
    expect(await stepOf(phone)).toBe("signed-in");
  });

  it("refuses a wrong code and lets the owner try again", async () => {
    await deviceThatSetItUp();
    const phone = await deviceWithPassword();

    const { error } = await finishSignIn(requestFrom(phone), "000000");
    expect(error).toContain("not right");
    expect(await stepOf(phone)).toBe("needs-code");

    expect(await finishSignIn(requestFrom(phone), "123 456")).toEqual({ error: null });
  });

  it("asks for six digits instead of spending a try on anything else", async () => {
    await deviceThatSetItUp();
    const phone = await deviceWithPassword();
    expect((await finishSignIn(requestFrom(phone), "12345")).error).toContain("six digits");
  });

  it("can be started again from an abandoned code step", async () => {
    await deviceThatSetItUp();
    const phone = await deviceWithPassword();

    await endSession(requestFrom(phone), "this-device");
    expect(await stepOf(phone)).toBe("signed-out");

    expect(await enterPassword(phone)).toEqual({ error: null, needsCode: true });
    expect(await finishSignIn(requestFrom(phone), RIGHT_CODE)).toEqual({ error: null });
  });

  it("accepts the password over an abandoned code step", async () => {
    await deviceThatSetItUp();
    const phone = await deviceWithPassword();
    expect(await enterPassword(phone)).toEqual({ error: null, needsCode: true });
  });

  it("says to start again when the sign-in ended before the code", async () => {
    await deviceThatSetItUp();
    const { error } = await finishSignIn(requestFrom(new Device()), RIGHT_CODE);
    expect(error).toContain("Start again");
  });
});

describe("setting up an authenticator", () => {
  it("gives a QR code and a key, and keeps this device signed in", async () => {
    const laptop = await deviceWithPassword();

    const setup = await startAuthenticatorSetup(requestFrom(laptop));
    expect(setup).toMatchObject({
      error: null,
      qrCode: expect.stringContaining("data:image/svg+xml"),
      setupKey: expect.stringContaining("key-"),
    });

    expect(await confirmAuthenticatorSetup(requestFrom(laptop), RIGHT_CODE)).toEqual({
      error: null,
    });
    expect(await stepOf(laptop)).toBe("signed-in");
  });

  it("asks for no code until it is confirmed", async () => {
    const laptop = await deviceWithPassword();
    await startAuthenticatorSetup(requestFrom(laptop));
    const { error } = await confirmAuthenticatorSetup(requestFrom(laptop), "000000");

    expect(error).toContain("not right");
    expect(await enterPassword(new Device())).toEqual({ error: null, needsCode: false });
  });

  it("starts afresh after an abandoned setup", async () => {
    const laptop = await deviceWithPassword();
    await startAuthenticatorSetup(requestFrom(laptop));
    expect((await startAuthenticatorSetup(requestFrom(laptop))).error).toBeNull();
    expect(server.factors).toHaveLength(1);
  });

  it("signs out the devices that gave only a password", async () => {
    const phone = await deviceWithPassword();
    await deviceThatSetItUp();
    expect(await stepOf(phone)).toBe("signed-out");
  });

  it("refuses a second authenticator and leaves the first alone", async () => {
    const laptop = await deviceThatSetItUp();
    expect((await startAuthenticatorSetup(requestFrom(laptop))).error).toContain("already");
    expect(server.factors).toMatchObject([{ status: "verified" }]);
  });
});
