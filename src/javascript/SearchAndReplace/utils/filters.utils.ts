import type {SearchFiltersValue} from '../SearchAndReplace.types.ts';

const FIELDS: ReadonlyArray<keyof SearchFiltersValue> = ['nodeTypes', 'createdAfter', 'createdBefore', 'modifiedAfter', 'modifiedBefore', 'path'];

const normalized = (value: SearchFiltersValue[keyof SearchFiltersValue]) =>
    Array.isArray(value) ? [...value].sort().join('\n') : value || '';

/** Whether two sets of filters give the same search: the order of the content types does not count. */
export const sameFilters = (a: SearchFiltersValue, b: SearchFiltersValue) =>
    FIELDS.every(field => normalized(a[field]) === normalized(b[field]));
