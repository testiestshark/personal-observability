import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signIn, signOut } from "@/lib/auth/auth.functions";

import { Route } from "./login";

vi.mock("@/lib/auth/auth.functions", () => ({
  getSignInStep: vi.fn(),
  signIn: vi.fn(),
  signInAsDev: vi.fn(),
  signOut: vi.fn(),
  signUp: vi.fn(),
  submitSignInCode: vi.fn(),
}));

function openLogin(step: "signed-out" | "needs-code") {
  vi.spyOn(Route, "useLoaderData").mockReturnValue(step);
  const Page = Route.options.component!;
  render(<Page />);
}

const codeBox = () => screen.queryByLabelText("Six-digit code");
const passwordBox = () => screen.queryByLabelText("Password");

beforeEach(() => {
  vi.spyOn(Route, "useRouteContext").mockReturnValue({ localDev: null });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the login page", () => {
  it("asks for the code once the password is accepted", async () => {
    vi.mocked(signIn).mockResolvedValue({ error: null, needsCode: true });
    openLogin("signed-out");
    expect(codeBox()).toBeNull();

    await userEvent.type(screen.getByLabelText("Email"), "me@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "12345678");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByLabelText("Six-digit code")).toBeVisible();
    expect(passwordBox()).toBeNull();
  });

  it("resumes at the code step, and goes back to the password on request", async () => {
    vi.mocked(signOut).mockResolvedValue({ error: null });
    openLogin("needs-code");
    expect(codeBox()).toBeVisible();

    await userEvent.click(screen.getByRole("button", { name: "Start again" }));

    expect(await screen.findByLabelText("Password")).toBeVisible();
    expect(vi.mocked(signOut).mock.lastCall).toEqual([{ data: { scope: "this-device" } }]);
  });

  it("stays at the code step and says why when starting again fails", async () => {
    vi.mocked(signOut).mockResolvedValue({ error: "Signing out did not finish. Try again." });
    openLogin("needs-code");
    await userEvent.click(screen.getByRole("button", { name: "Start again" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Try again");
    expect(codeBox()).toBeVisible();
  });
});
