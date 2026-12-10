export type NotReplaceableReason = 'DIFFERENT_SPELLING' | 'NOT_A_TEXT_FIELD' | 'SYSTEM_NAME' | 'REFERENCE' | 'MISSING_LINK_TARGET'
    | 'PUBLICATION_WORKFLOW' | 'MARKED_FOR_DELETION' | 'LOCKED' | 'LOCKED_BY_ME';

export interface MatchingProperty {
    name: string;
    value?: string | null;
    label?: string | null;
    replaceable: boolean;
    notReplaceableReason?: NotReplaceableReason | null;
    insideWord?: boolean | null;
    sharedByAllLanguages?: boolean | null;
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
    publicationStatus?: PublicationStatus | null;
    publicationStatusUser?: string | null;
    publicationStatusDate?: string | null;
    lockStatus?: LockStatus | null;
    lockKind?: LockKind | null;
    lockOwners?: string[] | null;
    workInProgress?: WorkInProgress | null;
    workInProgressLanguages?: string[] | null;
    parentContainerPath?: string | null;
    matchingProperties?: Array<MatchingProperty | null> | null;
}

/** Whether a property has one value per language, or one value that every language shares. */
export type Internationalized = 'i18n' | 'shared';

export interface ResultRow {
    id: string;
    uuid: string;
    name: string;
    displayName?: string | null;
    nodeType: string;
    nodeTypeLabel?: string | null;
    path: string;
    parentContainerPath?: string | null;
    created?: string | null;
    lastModified?: string | null;
    publicationStatus?: PublicationStatus | null;
    publicationStatusUser?: string | null;
    publicationStatusDate?: string | null;
    lockStatus?: LockStatus | null;
    lockKind?: LockKind | null;
    lockOwners?: string[] | null;
    workInProgress?: WorkInProgress | null;
    workInProgressLanguages?: string[] | null;
    property: string;
    value?: string | null;
    replaceable: boolean;
    notReplaceableReason?: NotReplaceableReason | null;
    insideWord: boolean;
    internationalized: Internationalized;
}

/** How the term matches the words of a text: as a whole word, or anywhere, inside a longer word too. */
export type WordMatch = 'WHOLE_WORD' | 'PART_OF_WORD';

/** The case in which the replacement is written: as typed, or in the case of each hit. */
export type ReplacementCase = 'AS_TYPED' | 'KEEP_ORIGINAL';

/** How the term of a search matches: in its case or any case, as a whole word or anywhere. */
export interface SearchOptions {
    matchCase: boolean;
    wordMatch: WordMatch;
}

export interface ReplaceableRow extends ResultRow {
    replaceable: true;
}

export interface PropertyRef {
    nodeUuid: string;
    name: string;
}

export interface SearchNodesData {
    searchAndReplace?: {
        searchNodes?: {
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

// A part of a text value, from start included to end excluded, in UTF-16 code units as string indexes count
export interface TextRange {
    start: number;
    end: number;
}

export interface PropertyPreview {
    name: string;
    currentValue?: string | null;
    newValue?: string | null;
    label?: string | null;
    occurrences: number;
    sharedByAllLanguages?: boolean | null;
    // The parts of newValue that the replacement writes
    written?: TextRange[] | null;
}

export interface NodePreview {
    nodeUuid: string;
    nodePath?: string | null;
    error?: string | null;
    failure?: ReplaceError | null;
    propertyPreviews?: PropertyPreview[] | null;
}

export interface PreviewReplaceData {
    searchAndReplace?: {
        previewReplace?: NodePreview[] | null;
    } | null;
}

export interface ReplaceSummary {
    occurrences: number;
    properties: number;
    items: number;
    failedItems: number;
}

export interface PreviewReplaceSummaryData {
    searchAndReplace?: {
        previewReplaceSummary?: ReplaceSummary | null;
    } | null;
}

export type FailureReason = 'PUBLICATION_WORKFLOW' | 'MARKED_FOR_DELETION' | 'LOCKED' | 'LOCKED_BY_ME' | 'VALUE_TOO_LONG' | 'MISSING_LINK_TARGET'
    | 'LINK_CHANGED' | 'REGEX_TIMEOUT' | 'NOT_FOUND' | 'ACCESS_DENIED' | 'OTHER';

/** A selected item that could not be previewed or replaced: the message of the server, in English, and why */
export interface ReplaceError {
    nodeUuid?: string | null;
    message: string;
    nodePath?: string | null;
    reason?: FailureReason | null;
    property?: string | null;
    propertyLabel?: string | null;
    maxLength?: number | null;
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

/** The publication statuses of an item in the language of the search, as jContent shows them in its lists, in the filter's order */
export const PUBLICATION_STATUSES = ['NEVER_PUBLISHED', 'UNPUBLISHED', 'MARKED_FOR_DELETION', 'PUBLISHED', 'MODIFIED'] as const;

export type PublicationStatus = typeof PUBLICATION_STATUSES[number];

/** Whether an item is locked for the user, in the language of the search, in the filter's order */
export const LOCK_STATUSES = ['NOT_LOCKED', 'LOCKED_BY_ME', 'LOCKED'] as const;

export type LockStatus = typeof LOCK_STATUSES[number];

/** What locks an item */
export type LockKind = 'USER' | 'PUBLICATION_WORKFLOW' | 'MARKED_FOR_DELETION';

/** The work in progress of an item in the language of the search, as jContent shows it, in the filter's order */
export const WORK_IN_PROGRESS = ['OFF', 'LANGUAGE', 'ALL_CONTENT'] as const;

export type WorkInProgress = typeof WORK_IN_PROGRESS[number];

/** Filters of the search, as the filter bar edits them: days as YYYY-MM-DD, a path of the site */
export interface SearchFiltersValue {
    nodeTypes?: string[];
    createdAfter?: string;
    createdBefore?: string;
    modifiedAfter?: string;
    modifiedBefore?: string;
    path?: string;
    publicationStatuses?: PublicationStatus[];
    lockStatuses?: LockStatus[];
    workInProgress?: WorkInProgress[];
}
