import { describe, expect, it } from "vitest";
import { sameFilters } from "./filters.utils.ts";

describe("sameFilters", () => {
  it("finds two lists of the same values the same, in any order", () => {
    expect(
      sameFilters({ nodeTypes: ["jnt:text", "jnt:news"] }, { nodeTypes: ["jnt:news", "jnt:text"] }),
    ).toBe(true);
  });

  it("finds a filter that is not set the same as an empty one", () => {
    expect(sameFilters({}, { path: "", nodeTypes: [] })).toBe(true);
  });

  it("tells two filters apart when one value differs", () => {
    expect(
      sameFilters(
        { path: "/sites/demo/home", createdAfter: "2026-01-01" },
        { path: "/sites/demo/home", createdAfter: "2026-01-02" },
      ),
    ).toBe(false);
  });

  it("tells two filters apart when a list holds one more value", () => {
    expect(
      sameFilters({ lockStatuses: ["LOCKED"] }, { lockStatuses: ["LOCKED", "LOCKED_BY_ME"] }),
    ).toBe(false);
  });
});
