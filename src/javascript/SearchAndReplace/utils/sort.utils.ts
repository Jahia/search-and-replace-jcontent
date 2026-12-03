import type {SortDirection} from '@jahia/moonstone/DataTable';
import type {ResultRow} from '../SearchAndReplace.types.ts';

/** The columns of the results table that sort. */
export type ResultSortKey = 'displayName' | 'property' | 'nodeTypeLabel' | 'path' | 'lastModified';

const time = (value: string | null | undefined) => (value ? Date.parse(value) : Number.NaN);

/**
 * Orders the rows on the client: the screen holds the matches of 200 items at most. A row with no value
 * goes last in both directions, and the path then the property break ties, so the order never depends
 * on the server's.
 */
export const sortResults = (rows: ResultRow[], sortBy: ResultSortKey, direction: SortDirection, collator: Intl.Collator) => {
    const sign = direction === 'descending' ? -1 : 1;
    const text = (row: ResultRow) => {
        switch (sortBy) {
            case 'displayName':
                return row.displayName || row.name || '';
            case 'property':
                return row.property || '';
            case 'nodeTypeLabel':
                return row.nodeTypeLabel || row.nodeType || '';
            default:
                return row.path || '';
        }
    };

    const compare = (left: ResultRow, right: ResultRow) => {
        if (sortBy === 'lastModified') {
            const a = time(left.lastModified);
            const b = time(right.lastModified);
            if (Number.isNaN(a) || Number.isNaN(b)) {
                return Number.isNaN(a) === Number.isNaN(b) ? 0 : (Number.isNaN(a) ? 1 : -1);
            }

            return sign * (a - b);
        }

        const a = text(left);
        const b = text(right);
        if (!a || !b) {
            return a === b ? 0 : (a ? -1 : 1);
        }

        return sign * collator.compare(a, b);
    };

    return [...rows].sort((left, right) => compare(left, right) ||
        collator.compare(left.path || '', right.path || '') ||
        collator.compare(left.property || '', right.property || ''));
};
