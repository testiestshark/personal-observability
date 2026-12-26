import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { AuthenticatorSetup } from "./authenticator-setup";

const started = { error: null, qrCode: "data:image/svg+xml;utf-8,<svg/>", setupKey: "SETUPKEY" };

function renderSetup(props: Partial<Parameters<typeof AuthenticatorSetup>[0]> = {}) {
  const onStart = vi.fn().mockResolvedValue(started);
  const onConfirm = vi.fn().mockResolvedValue({ error: null });
  render(<AuthenticatorSetup isSetUp={false} onStart={onStart} onConfirm={onConfirm} {...props} />);
  return { onStart, onConfirm };
}

const start = () => userEvent.click(screen.getByRole("button", { name: "Set up authenticator" }));

describe("AuthenticatorSetup", () => {
  it("warns before starting that other devices will have to sign in again", () => {
    renderSetup();
    expect(screen.getByText(/other devices will have to sign in again/i)).toBeVisible();
  });

  it("shows the QR code and the key, then confirms with the typed code", async () => {
    const { onConfirm } = renderSetup();
    await start();

    expect(await screen.findByRole("img", { name: /QR code/ })).toHaveAttribute(
      "src",
      started.qrCode,
    );
    expect(screen.getByText("SETUPKEY")).toBeVisible();

    await userEvent.type(screen.getByLabelText("Six-digit code"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onConfirm.mock.calls).toEqual([["123456"]]);
  });

  it("shows why a code was refused and lets the owner try again", async () => {
    renderSetup({ onConfirm: vi.fn().mockResolvedValue({ error: "That code is not right." }) });
    await start();
    await userEvent.type(await screen.findByLabelText("Six-digit code"), "000000");
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("not right");
    expect(screen.getByLabelText("Six-digit code")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled();
  });

  it("reports a setup that could not start", async () => {
    renderSetup({ onStart: vi.fn().mockRejectedValue(new Error("offline")) });
    await start();
    expect(await screen.findByRole("alert")).toHaveTextContent("Try again");
  });

  it("says so once set up, and offers no way to change or remove it", () => {
    renderSetup({ isSetUp: true });
    expect(screen.getByText(/Every new sign-in asks for a code/)).toBeVisible();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
