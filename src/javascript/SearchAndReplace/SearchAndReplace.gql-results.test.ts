import { describe, expect, it } from "vitest";
import {
  nodePreviewsOf,
  replaceResultOf,
  replaceSummaryOf,
  searchResultsOf,
  siteLanguagesOf,
} from "./SearchAndReplace.gql-results.ts";
import type { PreviewReplaceData, SearchNodesData } from "./SearchAndReplace.gql-results.ts";

type Results = NonNullable<NonNullable<SearchNodesData["searchAndReplace"]>["searchNodes"]>;
type SchemaNode = NonNullable<NonNullable<Results["nodes"]>[number]>;
type SchemaProperty = NonNullable<NonNullable<SchemaNode["matchingProperties"]>[number]>;
type SchemaPreview = NonNullable<
  NonNullable<NonNullable<PreviewReplaceData["searchAndReplace"]>["previewReplace"]>[number]
>;

// An item as the server sends it, every field set
const schemaNode = (fields: Partial<SchemaNode>): SchemaNode => ({
  uuid: "uuid-1",
  path: "/sites/demo/contents/item",
  name: "item",
  displayName: "Item",
  nodeType: "jnt:text",
  nodeTypeLabel: "Text",
  created: "2026-12-01T10:00:00Z",
  lastModified: "2026-12-02T10:00:00Z",
  publicationStatus: "PUBLISHED",
  publicationStatusUser: "root",
  publicationStatusDate: "2026-12-02T10:00:00Z",
  lockStatus: "NOT_LOCKED",
  lockKind: null,
  lockOwners: [],
  workInProgress: "OFF",
  workInProgressLanguages: [],
  parentContainerPath: "/sites/demo/contents",
  matchingProperties: [],
  ...fields,
});

const schemaProperty = (fields: Partial<SchemaProperty>): SchemaProperty => ({
  name: "text",
  value: "The dwarves",
  label: "Text",
  replaceable: true,
  notReplaceableReason: null,
  insideWord: false,
  sharedByAllLanguages: false,
  ...fields,
});

const searchData = (
  nodes: Results["nodes"],
  truncated: boolean | null = false,
): SearchNodesData => ({
  searchAndReplace: { searchNodes: { truncated, nodes } },
});

describe("searchResultsOf", () => {
  it("gives no results before the server answers", () => {
    expect(searchResultsOf(undefined)).toBeNull();
  });

  it("leaves out an item that lacks its id, path, name or type, and keeps the others", () => {
    const data = searchData([
      schemaNode({ uuid: "kept" }),
      schemaNode({ uuid: null }),
      schemaNode({ uuid: "no-path", path: null }),
      null,
      schemaNode({ uuid: "no-type", nodeType: null }),
    ]);

    expect(searchResultsOf(data)?.nodes.map((node) => node.uuid)).toEqual(["kept"]);
  });

  it("drops the empty entries of the lists of an item, and a matching property without a name", () => {
    const data = searchData([
      schemaNode({
        lockOwners: ["alice", null],
        matchingProperties: [
          schemaProperty({ name: "text" }),
          null,
          schemaProperty({ name: null }),
        ],
      }),
    ]);

    const [node] = searchResultsOf(data)?.nodes ?? [];
    expect(node.lockOwners).toEqual(["alice"]);
    expect(node.matchingProperties?.map((property) => property?.name)).toEqual(["text"]);
  });

  it("does not offer to replace a property when the server does not say it can", () => {
    const data = searchData([
      schemaNode({ matchingProperties: [schemaProperty({ replaceable: null })] }),
    ]);

    expect(searchResultsOf(data)?.nodes[0].matchingProperties?.[0]?.replaceable).toBe(false);
  });

  it("says the list is cut only when the server says so", () => {
    expect(searchResultsOf(searchData([], true))?.truncated).toBe(true);
    expect(searchResultsOf(searchData([], null))?.truncated).toBe(false);
  });
});

describe("siteLanguagesOf", () => {
  it("gives the languages of the site in their order, without empty entries", () => {
    const data = {
      jcr: {
        nodeByPath: {
          uuid: "site",
          workspace: "EDIT" as const,
          languages: { values: ["en", null, "fr"] },
        },
      },
    };

    expect(siteLanguagesOf(data)).toEqual(["en", "fr"]);
    expect(siteLanguagesOf(undefined)).toEqual([]);
  });
});

describe("nodePreviewsOf", () => {
  const preview = (fields: Partial<SchemaPreview>): SchemaPreview => ({
    nodeUuid: "uuid-1",
    nodePath: "/sites/demo/contents/item",
    error: null,
    failure: null,
    propertyPreviews: [],
    ...fields,
  });

  it("leaves out an item without its id, and a written range without its start or end", () => {
    const data = {
      searchAndReplace: {
        previewReplace: [
          preview({ nodeUuid: null }),
          preview({
            propertyPreviews: [
              {
                name: "text",
                currentValue: "The dwarves",
                newValue: "The dwarrows",
                label: "Text",
                occurrences: null,
                sharedByAllLanguages: false,
                written: [{ start: 4, end: 12 }, { start: null, end: 3 }, null],
              },
            ],
          }),
        ],
      },
    };

    const previews = nodePreviewsOf(data);
    expect(previews.map((item) => item.nodeUuid)).toEqual(["uuid-1"]);
    expect(previews[0].propertyPreviews?.[0].written).toEqual([{ start: 4, end: 12 }]);
    expect(previews[0].propertyPreviews?.[0].occurrences).toBe(0);
  });
});

describe("replaceSummaryOf", () => {
  it("counts a missing count as 0, and gives no summary when the server sends none", () => {
    const data = {
      searchAndReplace: {
        previewReplaceSummary: { occurrences: 7, properties: 3, items: null, failedItems: 0 },
      },
    };

    expect(replaceSummaryOf(data)).toEqual({
      occurrences: 7,
      properties: 3,
      items: 0,
      failedItems: 0,
    });
    expect(replaceSummaryOf({ searchAndReplace: { previewReplaceSummary: null } })).toBeNull();
  });
});

describe("replaceResultOf", () => {
  it("gives empty lists and no update when the server sends no result", () => {
    expect(replaceResultOf({ searchAndReplace: null })).toEqual({
      successfulNodes: [],
      unchangedNodes: [],
      failedNodes: [],
      totalPropertiesUpdated: 0,
      errors: [],
    });
  });

  it("keeps each error, with an empty message when the server sends none", () => {
    const data = {
      searchAndReplace: {
        replaceInNodes: {
          successfulNodes: ["a", null],
          unchangedNodes: [],
          failedNodes: ["b"],
          totalPropertiesUpdated: 1,
          errors: [
            {
              nodeUuid: "b",
              message: null,
              nodePath: "/sites/demo/contents/b",
              reason: "LOCKED" as const,
              property: "text",
              propertyLabel: "Text",
              maxLength: null,
            },
          ],
        },
      },
    };

    const result = replaceResultOf(data);
    expect(result.successfulNodes).toEqual(["a"]);
    expect(result.errors).toEqual([
      {
        nodeUuid: "b",
        message: "",
        nodePath: "/sites/demo/contents/b",
        reason: "LOCKED",
        property: "text",
        propertyLabel: "Text",
        maxLength: null,
      },
    ]);
  });
});
