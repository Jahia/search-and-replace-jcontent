import type {SortDirection} from '@jahia/moonstone/DataTable';
import type {SearchNode} from '../SearchAndReplace.types.ts';

/** The columns of the results table that sort. */
export type ResultSortKey = 'displayName' | 'nodeTypeLabel' | 'path' | 'lastModified' | 'matchingProperties';

const replaceableCount = (node: SearchNode) => (node.matchingProperties || []).filter(match => match?.replaceable).length;
const matchCount = (node: SearchNode) => (node.matchingProperties || []).filter(Boolean).length;
const time = (value: string | null | undefined) => (value ? Date.parse(value) : Number.NaN);

/**
 * Orders the results on the client: the screen holds 200 rows at most. A row with no value goes last
 * in both directions, and the path breaks ties, so the order never depends on the server's.
 */
export const sortResults = (rows: SearchNode[], sortBy: ResultSortKey, direction: SortDirection, collator: Intl.Collator) => {
    const sign = direction === 'descending' ? -1 : 1;
    const text = (node: SearchNode) => {
        switch (sortBy) {
            case 'displayName':
                return node.displayName || node.name || '';
            case 'nodeTypeLabel':
                return node.nodeTypeLabel || node.nodeType || '';
            default:
                return node.path || '';
        }
    };

    const compare = (left: SearchNode, right: SearchNode) => {
        if (sortBy === 'lastModified') {
            const a = time(left.lastModified);
            const b = time(right.lastModified);
            if (Number.isNaN(a) || Number.isNaN(b)) {
                return Number.isNaN(a) === Number.isNaN(b) ? 0 : (Number.isNaN(a) ? 1 : -1);
            }

            return sign * (a - b);
        }

        if (sortBy === 'matchingProperties') {
            return sign * ((replaceableCount(left) - replaceableCount(right)) || (matchCount(left) - matchCount(right)));
        }

        const a = text(left);
        const b = text(right);
        if (!a || !b) {
            return a === b ? 0 : (a ? -1 : 1);
        }

        return sign * collator.compare(a, b);
    };

    return [...rows].sort((left, right) => compare(left, right) || collator.compare(left.path || '', right.path || ''));
};
