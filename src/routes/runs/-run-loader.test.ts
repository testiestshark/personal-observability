import { isNotFound } from "@tanstack/react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getPublishedRun } from "@/lib/public-site/published-runs.functions";

import { Route } from "./$id";

vi.mock("@/lib/public-site/published-runs.functions", () => ({ getPublishedRun: vi.fn() }));

async function load(id: string): Promise<unknown> {
  const loader = Route.options.loader as (context: { params: { id: string } }) => Promise<unknown>;
  return loader({ params: { id } }).catch((error: unknown) => error);
}

describe("the public run page's loader", () => {
  beforeEach(() => vi.mocked(getPublishedRun).mockReset());

  // The route guard lets the signed-in owner open any path, and the second id has the
  // shape the guard looks for without being a valid UUID.
  it.each(["foo", "11111111-1111-1111-1111-111111111111"])(
    "answers the malformed id %s as not found, without a read",
    async (id) => {
      expect(isNotFound(await load(id))).toBe(true);
      expect(getPublishedRun).not.toHaveBeenCalled();
    },
  );

  it("answers a run that is not published as not found", async () => {
    vi.mocked(getPublishedRun).mockResolvedValue({ status: "missing" });
    expect(isNotFound(await load("0d6c4d0e-8a43-4f8e-9d0a-2f1a8c3f4b77"))).toBe(true);
  });
});
