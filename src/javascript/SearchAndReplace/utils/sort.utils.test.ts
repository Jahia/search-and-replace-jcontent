import { describe, expect, it } from "vitest";
import type { ResultRow } from "../SearchAndReplace.types.ts";
import { sortResults } from "./sort.utils.ts";

// The collator of the results table, for English
const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

const row = (name: string, fields: Partial<ResultRow> = {}): ResultRow => ({
  id: name,
  uuid: name,
  name,
  nodeType: "jnt:text",
  path: `/sites/demo/contents/${name}`,
  property: "text",
  replaceable: true,
  insideWord: false,
  internationalized: "i18n",
  ...fields,
});

const namesOf = (rows: ResultRow[]) => rows.map((result) => result.name);

describe("sortResults", () => {
  it("sorts the names in the order of the language, ascending and descending", () => {
    const rows = [row("zebra"), row("Émile"), row("apple"), row("item10"), row("item9")];

    expect(namesOf(sortResults(rows, "displayName", "ascending", collator))).toEqual([
      "apple",
      "Émile",
      "item9",
      "item10",
      "zebra",
    ]);
    expect(namesOf(sortResults(rows, "displayName", "descending", collator))).toEqual([
      "zebra",
      "item10",
      "item9",
      "Émile",
      "apple",
    ]);
  });

  it("sorts on the display name, and on the name of an item that has none", () => {
    const rows = [row("a-item", { displayName: "Zulu" }), row("b-item")];

    expect(namesOf(sortResults(rows, "displayName", "ascending", collator))).toEqual([
      "b-item",
      "a-item",
    ]);
  });

  it("sorts the dates by time, whatever their time zone", () => {
    // 01:00 UTC and 08:00 UTC: as text, the first one would come last
    const rows = [
      row("later", { created: "2026-12-05T08:00:00Z" }),
      row("earlier", { created: "2026-12-05T10:00:00+09:00" }),
    ];

    expect(namesOf(sortResults(rows, "created", "ascending", collator))).toEqual([
      "earlier",
      "later",
    ]);
  });

  it("puts the rows without a date last, ascending and descending", () => {
    const rows = [
      row("none"),
      row("old", { lastModified: "2020-01-01T00:00:00Z" }),
      row("new", { lastModified: "2026-01-01T00:00:00Z" }),
    ];

    expect(namesOf(sortResults(rows, "lastModified", "ascending", collator))).toEqual([
      "old",
      "new",
      "none",
    ]);
    expect(namesOf(sortResults(rows, "lastModified", "descending", collator))).toEqual([
      "new",
      "old",
      "none",
    ]);
  });

  it("orders the lock column as its filter does: not locked, locked by me, locked", () => {
    const rows = [
      row("locked", { lockStatus: "LOCKED" }),
      row("free", { lockStatus: "NOT_LOCKED" }),
      row("mine", { lockStatus: "LOCKED_BY_ME" }),
    ];

    expect(namesOf(sortResults(rows, "lockStatus", "ascending", collator))).toEqual([
      "free",
      "mine",
      "locked",
    ]);
  });

  it("orders the rows of equal value by path, then by property, in both directions", () => {
    const rows = [
      row("b", { displayName: "Same", path: "/sites/demo/b", property: "text" }),
      row("a2", { displayName: "Same", path: "/sites/demo/a", property: "text" }),
      row("a1", { displayName: "Same", path: "/sites/demo/a", property: "jcr:title" }),
    ];

    expect(namesOf(sortResults(rows, "displayName", "ascending", collator))).toEqual([
      "a1",
      "a2",
      "b",
    ]);
    expect(namesOf(sortResults(rows, "displayName", "descending", collator))).toEqual([
      "a1",
      "a2",
      "b",
    ]);
  });

  it("leaves the list it receives as it was", () => {
    const rows = [row("b"), row("a")];

    sortResults(rows, "displayName", "ascending", collator);

    expect(namesOf(rows)).toEqual(["b", "a"]);
  });
});
