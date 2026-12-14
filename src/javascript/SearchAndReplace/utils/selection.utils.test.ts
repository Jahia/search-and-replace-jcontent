import { describe, expect, it } from "vitest";
import type { ResultRow } from "../SearchAndReplace.types.ts";
import { selectionCountsOf, selectionLineOf } from "./selection.utils.ts";

const row = (id: string, replaceable = true): ResultRow => ({
  id,
  uuid: id,
  name: id,
  nodeType: "jnt:text",
  path: `/sites/demo/contents/${id}`,
  property: "text",
  replaceable,
  insideWord: false,
  internationalized: "i18n",
});

// 30 results that can be replaced, 10 on this page
const counts = { selectable: 30, pageSelectable: 10, isOnePage: false };

describe("selectionLineOf", () => {
  it("shows no line when nothing is selected", () => {
    expect(selectionLineOf({ ...counts, selected: 0, pageSelected: 0 })).toBeNull();
  });

  it("shows no line when every result fits on one page", () => {
    expect(
      selectionLineOf({ ...counts, selected: 30, pageSelected: 10, isOnePage: true }),
    ).toBeNull();
  });

  it("says that every result is selected, before any other rule", () => {
    expect(selectionLineOf({ ...counts, selected: 30, pageSelected: 10 })).toEqual({
      rule: "allSelected",
      count: 30,
    });
  });

  it("counts the rows selected on other pages when this page has none", () => {
    expect(selectionLineOf({ ...counts, selected: 4, pageSelected: 0 })).toEqual({
      rule: "otherPages",
      count: 4,
    });
  });

  it("gives the whole selection and its part on other pages when both pages hold some", () => {
    expect(selectionLineOf({ ...counts, selected: 14, pageSelected: 10 })).toEqual({
      rule: "someOnOtherPages",
      count: 14,
      other: 4,
    });
  });

  it("says that this page is selected when its rows are and no other row is", () => {
    expect(selectionLineOf({ ...counts, selected: 10, pageSelected: 10 })).toEqual({
      rule: "pageSelected",
      count: 10,
    });
  });

  it("shows no line when part of this page only is selected", () => {
    expect(selectionLineOf({ ...counts, selected: 3, pageSelected: 3 })).toBeNull();
  });
});

describe("selectionCountsOf", () => {
  it("counts only the rows that can be replaced, on every page and on this one", () => {
    const rows = [row("a"), row("b"), row("locked", false), row("c")];
    const pageRows = rows.slice(0, 3);
    const selection = new Set(["a", "locked", "c"]);

    expect(selectionCountsOf(rows, pageRows, selection, false)).toEqual({
      selectable: 3,
      selected: 2,
      pageSelectable: 2,
      pageSelected: 1,
      isOnePage: false,
    });
  });
});
