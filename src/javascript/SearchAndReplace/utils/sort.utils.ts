import type {SortDirection} from '@jahia/moonstone/DataTable';
import type {ResultRow} from '../SearchAndReplace.types.ts';

const RESULT_SORT_KEYS = ['displayName', 'property', 'internationalized', 'nodeTypeLabel', 'path', 'lastModified'] as const;

export type ResultSortKey = typeof RESULT_SORT_KEYS[number];

export const isResultSortKey = (key: string): key is ResultSortKey => (RESULT_SORT_KEYS as ReadonlyArray<string>).includes(key);

const time = (value: string | null | undefined) => (value ? Date.parse(value) : Number.NaN);

const text = (row: ResultRow, sortBy: Exclude<ResultSortKey, 'lastModified'>) => {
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
        if (sortBy === 'lastModified') {
            const a = time(left.lastModified);
            const b = time(right.lastModified);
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
