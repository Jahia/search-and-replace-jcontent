import type {SearchFiltersValue} from '../SearchAndReplace.types.ts';

const normalized = (value: SearchFiltersValue[keyof SearchFiltersValue]) =>
    Array.isArray(value) ? [...value].sort().join('\n') : value || '';

export const sameFilters = (a: SearchFiltersValue, b: SearchFiltersValue) =>
    (Object.keys({...a, ...b}) as Array<keyof SearchFiltersValue>).every(field => normalized(a[field]) === normalized(b[field]));
