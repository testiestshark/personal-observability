import { describe, expect, it } from "vitest";

import { publicHead, SITE_NAME } from "./brand";

function content(head: ReturnType<typeof publicHead>, key: string) {
  return head.meta.find(
    (tag) => ("name" in tag && tag.name === key) || ("property" in tag && tag.property === key),
  );
}

describe("publicHead", () => {
  it("titles the home page with the site's name alone", () => {
    const head = publicHead("A daily log.");
    expect(head.meta).toContainEqual({ title: SITE_NAME });
    expect(content(head, "og:title")).toMatchObject({ content: SITE_NAME });
    expect(content(head, "description")).toMatchObject({ content: "A daily log." });
    expect(content(head, "og:description")).toMatchObject({ content: "A daily log." });
  });

  it("puts a page's own name before the site's, in the tab and the link preview alike", () => {
    const head = publicHead("Published runs.", "Runs");
    expect(head.meta).toContainEqual({ title: "Runs | Rhys Frampton" });
    expect(content(head, "og:title")).toMatchObject({ content: "Runs | Rhys Frampton" });
  });

  it("never carries the private app's name", () => {
    expect(JSON.stringify(publicHead("One run.", "Run"))).not.toMatch(/observability/i);
  });
});
