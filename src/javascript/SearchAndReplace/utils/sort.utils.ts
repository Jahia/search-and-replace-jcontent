import type {SortDirection} from '@jahia/moonstone/DataTable';
import {LOCK_STATUSES, PUBLICATION_STATUSES, WORK_IN_PROGRESS} from '../SearchAndReplace.types.ts';
import type {ResultRow} from '../SearchAndReplace.types.ts';

const RESULT_SORT_KEYS = ['displayName', 'property', 'internationalized', 'nodeTypeLabel', 'path', 'publicationStatus', 'lockStatus', 'workInProgress', 'created', 'lastModified'] as const;

export type ResultSortKey = typeof RESULT_SORT_KEYS[number];

export const isResultSortKey = (key: string): key is ResultSortKey => (RESULT_SORT_KEYS as ReadonlyArray<string>).includes(key);

const time = (value: string | null | undefined) => (value ? Date.parse(value) : Number.NaN);

const rankIn = <T extends string>(values: ReadonlyArray<T>, value: T | null | undefined) => (value ? values.indexOf(value) : Number.NaN);

type NumericKey = 'publicationStatus' | 'lockStatus' | 'workInProgress' | 'created' | 'lastModified';

const isNumericKey = (key: ResultSortKey): key is NumericKey =>
    ['publicationStatus', 'lockStatus', 'workInProgress', 'created', 'lastModified'].includes(key);

// A date sorts by time, a state in its filter's order: from never published to modified, not locked to locked, off to all content
const numberOf = (row: ResultRow, sortBy: NumericKey) => {
    switch (sortBy) {
        case 'publicationStatus':
            return rankIn(PUBLICATION_STATUSES, row.publicationStatus);
        case 'lockStatus':
            return rankIn(LOCK_STATUSES, row.lockStatus);
        case 'workInProgress':
            return rankIn(WORK_IN_PROGRESS, row.workInProgress);
        case 'created':
            return time(row.created);
        case 'lastModified':
            return time(row.lastModified);
        default: {
            const unknownKey: never = sortBy;
            return unknownKey;
        }
    }
};

const text = (row: ResultRow, sortBy: Exclude<ResultSortKey, NumericKey>) => {
    switch (sortBy) {
        case 'displayName':
            return row.displayName || row.name || '';
        case 'property':
            return row.property || '';
        case 'internationalized':
            return row.internationalized;
        case 'nodeTypeLabel':
            return row.nodeTypeLabel || row.nodeType || '';
        case 'path':
            return row.path || '';
        default: {
            const unknownKey: never = sortBy;
            return unknownKey;
        }
    }
};

export const sortResults = (rows: ResultRow[], sortBy: ResultSortKey, direction: SortDirection, collator: Intl.Collator) => {
    const sign = direction === 'descending' ? -1 : 1;

    const compare = (left: ResultRow, right: ResultRow) => {
        if (isNumericKey(sortBy)) {
            const a = numberOf(left, sortBy);
            const b = numberOf(right, sortBy);
            if (Number.isNaN(a) || Number.isNaN(b)) {
                return Number.isNaN(a) === Number.isNaN(b) ? 0 : (Number.isNaN(a) ? 1 : -1);
            }

            return sign * (a - b);
        }

        const a = text(left, sortBy);
        const b = text(right, sortBy);
        if (!a || !b) {
            return a === b ? 0 : (a ? -1 : 1);
        }

        return sign * collator.compare(a, b);
    };

    return [...rows].sort((left, right) => compare(left, right) ||
        collator.compare(left.path || '', right.path || '') ||
        collator.compare(left.property || '', right.property || ''));
};
