// Reads the result of each query into the types of the module. The schema lets almost every field be
// null: an item that lacks a field the module needs is left out, a missing list is empty, a missing count is 0.
import type { ResultOf } from "gql.tada";
import type {
  GET_SITE_LANGUAGES_QUERY,
  GET_SITE_NODE_TYPES_QUERY,
  PREVIEW_REPLACE_QUERY,
  PREVIEW_REPLACE_SUMMARY_QUERY,
  REPLACE_IN_NODES_MUTATION,
  SEARCH_NODES_QUERY,
} from "./SearchAndReplace.gql-queries.ts";
import type {
  MatchingProperty,
  NodePreview,
  PropertyPreview,
  ReplaceError,
  ReplaceResult,
  ReplaceSummary,
  SearchNode,
  TextRange,
} from "./SearchAndReplace.types.ts";

export type SearchNodesData = ResultOf<typeof SEARCH_NODES_QUERY>;
export type SiteLanguagesData = ResultOf<typeof GET_SITE_LANGUAGES_QUERY>;
export type SiteNodeTypesData = ResultOf<typeof GET_SITE_NODE_TYPES_QUERY>;
export type PreviewReplaceData = ResultOf<typeof PREVIEW_REPLACE_QUERY>;
export type PreviewReplaceSummaryData = ResultOf<typeof PREVIEW_REPLACE_SUMMARY_QUERY>;
export type ReplaceInNodesData = ResultOf<typeof REPLACE_IN_NODES_MUTATION>;

type Item<List> = NonNullable<List> extends readonly (infer Value)[] ? NonNullable<Value> : never;
type SchemaNode = Item<
  NonNullable<NonNullable<SearchNodesData["searchAndReplace"]>["searchNodes"]>["nodes"]
>;
type SchemaPreview = Item<NonNullable<PreviewReplaceData["searchAndReplace"]>["previewReplace"]>;

const isPresent = <Value>(value: Value | null | undefined): value is Value =>
  value !== null && value !== undefined;

const presentOf = <Value>(list: readonly (Value | null)[] | null | undefined): Value[] =>
  (list ?? []).filter(isPresent);

/** The languages of the site, in the order of its settings */
export const siteLanguagesOf = (data: SiteLanguagesData | undefined): string[] =>
  presentOf(data?.jcr?.nodeByPath?.languages?.values);

/** The content types that the filter bar offers: a name, and its display name when the site has one */
export const siteNodeTypesOf = (
  data: SiteNodeTypesData | undefined,
): { name: string; displayName: string | null }[] =>
  presentOf(data?.jcr?.nodeTypes?.nodes).flatMap(({ name, displayName }) =>
    name ? [{ name, displayName }] : [],
  );

const matchingPropertyOf = (property: Item<SchemaNode["matchingProperties"]>): MatchingProperty[] =>
  property.name === null
    ? []
    : [{ ...property, name: property.name, replaceable: Boolean(property.replaceable) }];

const searchNodeOf = (node: SchemaNode): SearchNode[] => {
  const { uuid, path, name, nodeType } = node;
  if (uuid === null || path === null || name === null || nodeType === null) {
    return [];
  }

  return [
    {
      ...node,
      uuid,
      path,
      name,
      nodeType,
      lockOwners: presentOf(node.lockOwners),
      workInProgressLanguages: presentOf(node.workInProgressLanguages),
      matchingProperties: presentOf(node.matchingProperties).flatMap(matchingPropertyOf),
    },
  ];
};

/** The items that a search found, and whether the server cut the list at its limit */
export const searchResultsOf = (
  data: SearchNodesData | undefined,
): { truncated: boolean; nodes: SearchNode[] } | null => {
  const results = data?.searchAndReplace?.searchNodes;
  return results
    ? {
        truncated: Boolean(results.truncated),
        nodes: presentOf(results.nodes).flatMap(searchNodeOf),
      }
    : null;
};

const replaceErrorOf = <Error extends { message: string | null }>(
  error: Error,
): ReplaceError & Omit<Error, "message"> => ({
  ...error,
  message: error.message ?? "",
});

const textRangeOf = ({ start, end }: { start: number | null; end: number | null }): TextRange[] =>
  start === null || end === null ? [] : [{ start, end }];

const propertyPreviewOf = (property: Item<SchemaPreview["propertyPreviews"]>): PropertyPreview[] =>
  property.name === null
    ? []
    : [
        {
          ...property,
          name: property.name,
          occurrences: property.occurrences ?? 0,
          written: presentOf(property.written).flatMap(textRangeOf),
        },
      ];

const nodePreviewOf = (preview: SchemaPreview): NodePreview[] =>
  preview.nodeUuid === null
    ? []
    : [
        {
          ...preview,
          nodeUuid: preview.nodeUuid,
          failure: preview.failure && replaceErrorOf(preview.failure),
          propertyPreviews: presentOf(preview.propertyPreviews).flatMap(propertyPreviewOf),
        },
      ];

/** The items of one page of the preview, each with its changes or why it cannot change */
export const nodePreviewsOf = (data: PreviewReplaceData | undefined): NodePreview[] =>
  presentOf(data?.searchAndReplace?.previewReplace).flatMap(nodePreviewOf);

/** What the replacement would change, on every page of the preview */
export const replaceSummaryOf = (
  data: PreviewReplaceSummaryData | undefined,
): ReplaceSummary | null => {
  const summary = data?.searchAndReplace?.previewReplaceSummary;
  return summary
    ? {
        occurrences: summary.occurrences ?? 0,
        properties: summary.properties ?? 0,
        items: summary.items ?? 0,
        failedItems: summary.failedItems ?? 0,
      }
    : null;
};

/** What the replacement changed, and what it could not change */
export const replaceResultOf = (data: ReplaceInNodesData): ReplaceResult => {
  const result = data.searchAndReplace?.replaceInNodes;
  return {
    successfulNodes: presentOf(result?.successfulNodes),
    unchangedNodes: presentOf(result?.unchangedNodes),
    failedNodes: presentOf(result?.failedNodes),
    totalPropertiesUpdated: result?.totalPropertiesUpdated ?? 0,
    errors: presentOf(result?.errors).map(replaceErrorOf),
  };
};
