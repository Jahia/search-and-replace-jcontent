import { describe, expect, it } from "vitest";
import type { MatchingProperty, SearchNode } from "../SearchAndReplace.types.ts";
import { groupByItem, toResultRows } from "./rows.utils.ts";

const node = (uuid: string, matchingProperties: Array<MatchingProperty | null>): SearchNode => ({
  uuid,
  path: `/sites/demo/contents/${uuid}`,
  name: uuid,
  nodeType: "jnt:text",
  matchingProperties,
});

describe("toResultRows", () => {
  it("gives one row per matching property, whose id names the item and the property", () => {
    const rows = toResultRows([
      node("a", [
        { name: "jcr:title", replaceable: true },
        { name: "text", replaceable: true },
      ]),
      node("b", [{ name: "text", replaceable: true }]),
    ]);

    expect(rows.map((row) => row.id)).toEqual(["a/jcr:title", "a/text", "b/text"]);
  });

  it("leaves out a matching property that has no name", () => {
    const rows = toResultRows([
      node("a", [null, { name: "", replaceable: true }, { name: "text", replaceable: true }]),
    ]);

    expect(rows.map((row) => row.property)).toEqual(["text"]);
  });

  it("makes a row not replaceable when the server gives a reason, even if it says replaceable", () => {
    const [row] = toResultRows([
      node("a", [{ name: "text", replaceable: true, notReplaceableReason: "DIFFERENT_SPELLING" }]),
    ]);

    expect(row.replaceable).toBe(false);
  });

  it("marks a field that all languages share as shared, and any other field as translated", () => {
    const rows = toResultRows([
      node("a", [
        { name: "price", replaceable: true, sharedByAllLanguages: true },
        { name: "text", replaceable: true, sharedByAllLanguages: null },
      ]),
    ]);

    expect(rows.map((row) => row.internationalized)).toEqual(["shared", "i18n"]);
  });
});

describe("groupByItem", () => {
  it("groups the properties of each item, in the order the items first appear", () => {
    const groups = groupByItem([
      { nodeUuid: "b", name: "text" },
      { nodeUuid: "a", name: "jcr:title" },
      { nodeUuid: "b", name: "jcr:title" },
    ]);

    expect(groups).toEqual([
      [
        { nodeUuid: "b", name: "text" },
        { nodeUuid: "b", name: "jcr:title" },
      ],
      [{ nodeUuid: "a", name: "jcr:title" }],
    ]);
  });
});
