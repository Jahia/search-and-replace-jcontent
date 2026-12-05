/** Shapes of the GraphQL results in SearchAndReplace.gql-queries.ts */

export type NotReplaceableReason = 'DIFFERENT_SPELLING' | 'NOT_A_TEXT_FIELD' | 'SYSTEM_NAME' | 'REFERENCE' | 'MISSING_LINK_TARGET';

export interface MatchingProperty {
    name: string;
    value?: string | null;
    label?: string | null;
    replaceable: boolean;
    notReplaceableReason?: NotReplaceableReason | null;
}

export interface SearchNode {
    uuid: string;
    path: string;
    name: string;
    displayName?: string | null;
    nodeType: string;
    nodeTypeLabel?: string | null;
    created?: string | null;
    lastModified?: string | null;
    parentPath?: string | null;
    parentContainerPath?: string | null;
    matchingProperties?: Array<MatchingProperty | null> | null;
}

/**
 * One row of the results table: one matching property of one content item. Selecting the row selects
 * that property of that item.
 */
export interface ResultRow {
    /** The item uuid and the property name, unique in a search */
    id: string;
    uuid: string;
    name: string;
    displayName?: string | null;
    nodeType: string;
    nodeTypeLabel?: string | null;
    path: string;
    parentContainerPath?: string | null;
    lastModified?: string | null;
    /** The property name, such as jcr:title */
    property: string;
    value?: string | null;
    replaceable: boolean;
    notReplaceableReason?: NotReplaceableReason | null;
}

/** A property of a content item, as previewReplace and replaceInNodes take it */
export interface PropertyRef {
    nodeUuid: string;
    name: string;
}

export interface SearchNodesData {
    searchAndReplace?: {
        searchNodes?: {
            totalCount: number;
            truncated: boolean;
            nodes?: Array<SearchNode | null> | null;
        } | null;
    } | null;
}

export interface SiteLanguagesData {
    jcr?: {
        nodeByPath?: {
            languages?: {values?: string[] | null} | null;
        } | null;
    } | null;
}

export interface SiteNodeTypesData {
    jcr?: {
        nodeTypes?: {
            nodes?: Array<{name: string; displayName?: string | null} | null> | null;
        } | null;
    } | null;
}

export interface PropertyPreview {
    name: string;
    currentValue?: string | null;
    newValue?: string | null;
    label?: string | null;
    /** The occurrences of the term the replacement replaces in the property */
    occurrences: number;
}

export interface NodePreview {
    nodeUuid: string;
    nodePath?: string | null;
    error?: string | null;
    propertyPreviews?: PropertyPreview[] | null;
}

export interface PreviewReplaceData {
    searchAndReplace?: {
        previewReplace?: NodePreview[] | null;
    } | null;
}

/** What a replacement changes over the whole selection */
export interface ReplaceSummary {
    occurrences: number;
    properties: number;
    items: number;
}

export interface PreviewReplaceSummaryData {
    searchAndReplace?: {
        previewReplaceSummary?: ReplaceSummary | null;
    } | null;
}

export interface ReplaceError {
    nodeUuid?: string | null;
    message: string;
    nodePath?: string | null;
}

export interface ReplaceResult {
    successfulNodes: string[];
    unchangedNodes?: string[];
    failedNodes: string[];
    totalPropertiesUpdated: number;
    errors: ReplaceError[];
}

export interface ReplaceInNodesData {
    searchAndReplace: {
        replaceInNodes: ReplaceResult;
    };
}

/** Filters of the search, as the filter bar edits them: days as YYYY-MM-DD, a path of the site */
export interface SearchFiltersValue {
    nodeTypes?: string[];
    createdAfter?: string;
    createdBefore?: string;
    modifiedAfter?: string;
    modifiedBefore?: string;
    path?: string;
}
