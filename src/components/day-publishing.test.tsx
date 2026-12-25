import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { DayPublishing } from "./day-publishing";

// The day the clocks go back: an instant-based day would slip here.
const DAY = "2026-10-25";

describe("DayPublishing", () => {
  it("unpublishes the day being viewed when switched off", async () => {
    const onChange = vi.fn().mockResolvedValue(null);
    render(<DayPublishing day={DAY} published onChange={onChange} />);

    const control = screen.getByRole("switch", { name: /show this day on the public site/i });
    expect(control).toBeChecked();
    await userEvent.click(control);

    expect(onChange).toHaveBeenCalledExactlyOnceWith(DAY, false);
  });

  it("republishes a hidden day when switched on", async () => {
    const onChange = vi.fn().mockResolvedValue(null);
    render(<DayPublishing day={DAY} published={false} onChange={onChange} />);

    const control = screen.getByRole("switch");
    expect(control).not.toBeChecked();
    await userEvent.click(control);

    expect(onChange).toHaveBeenCalledExactlyOnceWith(DAY, true);
  });

  it("keeps showing the stored state, with the reason, when the change fails", async () => {
    const onChange = vi.fn().mockResolvedValue("Could not hide this day.");
    render(<DayPublishing day={DAY} published onChange={onChange} />);

    await userEvent.click(screen.getByRole("switch"));

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not hide this day.");
    expect(screen.getByRole("switch")).toBeChecked();
    expect(screen.getByRole("switch")).toBeEnabled();
  });

  it("treats a request that never arrives as a failure", async () => {
    const onChange = vi.fn().mockRejectedValue(new Error("offline"));
    render(<DayPublishing day={DAY} published onChange={onChange} />);

    await userEvent.click(screen.getByRole("switch"));

    expect(await screen.findByRole("alert")).toHaveTextContent(/try again/i);
  });

  it("offers no switch when it is not known whether the day is published", () => {
    render(<DayPublishing day={DAY} published={null} onChange={vi.fn()} />);

    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(screen.getByText(/can't tell whether this day is public/i)).toBeInTheDocument();
  });
});
