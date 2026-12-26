import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { SignOutControls } from "./sign-out-controls";

describe("SignOutControls", () => {
  it("signs out this device only from the plain button", async () => {
    const onSignOut = vi.fn().mockResolvedValue({ error: null });
    render(<SignOutControls onSignOut={onSignOut} />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(onSignOut.mock.calls).toEqual([["this-device"]]);
  });

  it("signs out every device from the other", async () => {
    const onSignOut = vi.fn().mockResolvedValue({ error: null });
    render(<SignOutControls onSignOut={onSignOut} />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out everywhere" }));
    expect(onSignOut.mock.calls).toEqual([["everywhere"]]);
  });

  it("warns that another device may keep access for up to an hour", () => {
    render(<SignOutControls onSignOut={vi.fn()} />);
    expect(screen.getByText(/another device may keep access for up to an hour/i)).toBeVisible();
  });

  it("shows why signing out failed and lets the owner try again", async () => {
    const onSignOut = vi.fn().mockResolvedValue({ error: "Other devices may still be signed in." });
    render(<SignOutControls onSignOut={onSignOut} />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out everywhere" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("may still be signed in");
    expect(screen.getByRole("button", { name: "Sign out everywhere" })).toBeEnabled();
  });

  it("reports a request that never reached the server", async () => {
    const onSignOut = vi.fn().mockRejectedValue(new Error("offline"));
    render(<SignOutControls onSignOut={onSignOut} />);
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Try again");
  });
});
