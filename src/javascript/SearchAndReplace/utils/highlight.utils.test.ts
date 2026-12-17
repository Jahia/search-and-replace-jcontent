import { describe, expect, it } from "vitest";
import { isHtmlContent } from "./highlight.utils.tsx";

describe("isHtmlContent", () => {
  it("tells a rich text from a plain text", () => {
    expect(isHtmlContent("<p>Acme</p>")).toBe(true);
    expect(isHtmlContent("Acme<br/>corp")).toBe(true);
    expect(isHtmlContent("</p>")).toBe(true);
    expect(isHtmlContent("3 < 4 and 5 > 4")).toBe(false);
    expect(isHtmlContent("Acme <b")).toBe(false);
    expect(isHtmlContent("Acme")).toBe(false);
    expect(isHtmlContent(null)).toBe(false);
  });

  it("reads a long value quickly", () => {
    const value = `Acme ${"<b".repeat(100_000)}`;
    const start = performance.now();

    expect(isHtmlContent(value)).toBe(false);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
