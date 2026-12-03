import {useRef, useState} from 'react';
import type {KeyboardEvent} from 'react';
import {useTranslation} from 'react-i18next';
import type {TFunction} from 'i18next';
import {Button, CheckboxGroup, CheckboxItem, DateTimeInput, FolderOpen, Input, SearchInput, Typography} from '@jahia/moonstone';
import {CollectionBar} from '../../vendor/moonstone/CollectionBar/index.ts';
import type {CollectionBarFilter} from '../../vendor/moonstone/CollectionBar/index.ts';
import type {SearchFiltersValue} from '../SearchAndReplace.types.ts';
import styles from './FilterBar.module.scss';

export interface NodeTypeOption {
    value: string;
    label: string;
}

type FilterKey = 'contentType' | 'created' | 'modified' | 'path';
type FilterField = keyof SearchFiltersValue;

// The fields of the search filters that each filter of the bar edits
const FIELDS: Record<FilterKey, FilterField[]> = {
    contentType: ['nodeTypes'],
    created: ['createdAfter', 'createdBefore'],
    modified: ['modifiedAfter', 'modifiedBefore'],
    path: ['path']
};

// The filters always in the bar, as empty chips until the editor picks a value; Add filter adds the others
const DISPLAYED_BY_DEFAULT: ReadonlyArray<FilterKey> = ['contentType', 'path'];

// From this many content types on, the selector has a search field above the list
const SEARCH_FROM = 12;

const fieldsOf = (filters: SearchFiltersValue, key: FilterKey): SearchFiltersValue =>
    Object.fromEntries(FIELDS[key].map(field => [field, filters[field]]));

const formatDay = (day: string, locale: string) => {
    const date = new Date(`${day}T00:00:00`);
    if (Number.isNaN(date.getTime())) {
        return day;
    }

    try {
        return new Intl.DateTimeFormat(locale, {dateStyle: 'medium'}).format(date);
    } catch {
        return day;
    }
};

const dateRangeLabel = (t: TFunction, from: string | undefined, to: string | undefined, locale: string) => {
    const days = {from: from && formatDay(from, locale), to: to && formatDay(to, locale), interpolation: {escapeValue: false}};
    if (from && to) {
        return t('label.filterBar.dateBetween', days);
    }

    if (from) {
        return t('label.filterBar.dateSince', days);
    }

    return to ? t('label.filterBar.dateUntil', days) : '';
};

interface ContentTypeSelectorProps {
    readonly options: ReadonlyArray<NodeTypeOption>;
    readonly values: ReadonlyArray<string>;
    readonly onChange: (values: string[]) => void;
}

/** The content types as checkboxes, with a search above a long list, as the choice filters of browse-content-types. */
const ContentTypeSelector = ({options, values, onChange}: ContentTypeSelectorProps) => {
    const {t} = useTranslation('search-and-replace');
    const [term, setTerm] = useState('');
    const needle = term.trim().toLowerCase();
    const shown = needle ?
        options.filter(option => option.label.toLowerCase().includes(needle) || option.value.toLowerCase().includes(needle)) :
        options;

    return (
        <div className={styles.selectorFields}>
            {options.length >= SEARCH_FROM && (
                <SearchInput
                    className={styles.selectorControl}
                    aria-label={t('label.filterBar.searchContentTypes')}
                    placeholder={t('label.filterBar.searchContentTypes')}
                    value={term}
                    onChange={event => setTerm(event.target.value)}
                    onClear={() => setTerm('')}
                />
            )}
            {shown.length === 0 ? (
                <Typography variant="caption">{t('label.filterBar.noContentType')}</Typography>
            ) : (
                <div className={styles.choiceOptions} role="group" aria-label={t('label.filterBar.contentType')}>
                    <CheckboxGroup
                        name="snr-filter-content-type"
                        onChange={(_event, value, checked) => onChange(checked ? [...values, value] : values.filter(candidate => candidate !== value))}
                    >
                        {shown.map(option => (
                            <CheckboxItem
                                key={option.value}
                                id={`snr-filter-content-type-${option.value}`}
                                value={option.value}
                                label={option.label}
                                checked={values.includes(option.value)}
                            />
                        ))}
                    </CheckboxGroup>
                </div>
            )}
        </div>
    );
};

interface DateRangeSelectorProps {
    readonly from?: string;
    readonly to?: string;
    readonly locale: string;
    readonly onChange: (from: string | undefined, to: string | undefined) => void;
}

/** Two days, the first and the last of the range; either one may stay empty. */
const DateRangeSelector = ({from, to, locale, onChange}: DateRangeSelectorProps) => {
    const {t} = useTranslation('search-and-replace');
    const calendarLabels = {
        todayButton: t('label.filterBar.today'),
        nextMonth: t('label.filterBar.nextMonth'),
        previousMonth: t('label.filterBar.previousMonth')
    };

    return (
        <div className={styles.dateRange}>
            <DateTimeInput
                type="date"
                variant="outlined"
                locale={locale}
                i18n={calendarLabels}
                value={from || ''}
                maxDate={to || undefined}
                aria-label={t('label.filterBar.dateFrom')}
                placeholder={t('label.filterBar.dateFrom')}
                onChange={(_event, day) => onChange(day ? day.toString() : undefined, to)}
            />
            <DateTimeInput
                type="date"
                variant="outlined"
                locale={locale}
                i18n={calendarLabels}
                value={to || ''}
                minDate={from || undefined}
                aria-label={t('label.filterBar.dateTo')}
                placeholder={t('label.filterBar.dateTo')}
                onChange={(_event, day) => onChange(from, day ? day.toString() : undefined)}
            />
        </div>
    );
};

interface PathSelectorProps {
    readonly value?: string;
    readonly siteKey: string;
    readonly onChange: (value: string) => void;
    readonly onApply: () => void;
    readonly onPick?: () => void;
}

/** A typed path, applied on Enter, or a page or content item from the jContent picker. */
const PathSelector = ({value, siteKey, onChange, onApply, onPick}: PathSelectorProps) => {
    const {t} = useTranslation('search-and-replace');

    return (
        <div className={styles.pathSelector}>
            <Input
                className={styles.selectorControl}
                aria-label={t('label.filterBar.path')}
                placeholder={t('label.filterBar.pathPlaceholder', {example: `/sites/${siteKey}/home`, interpolation: {escapeValue: false}})}
                value={value || ''}
                onChange={event => onChange(event.target.value)}
                onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                    if (event.key === 'Enter') {
                        event.preventDefault();
                        onApply();
                    }
                }}
            />
            <Typography variant="caption">{t('label.filterBar.pathHint')}</Typography>
            {onPick && (
                <Button variant="outlined" icon={<FolderOpen/>} label={t('label.filterBar.pickPath')} onClick={onPick}/>
            )}
        </div>
    );
};

interface FilterBarProps {
    readonly filters: SearchFiltersValue;
    readonly nodeTypes: ReadonlyArray<NodeTypeOption>;
    readonly siteKey: string;
    /** The content language, for the picker */
    readonly language: string;
    /** The language of the interface, for the dates */
    readonly locale: string;
    readonly onChange: (filters: SearchFiltersValue) => void;
}

/**
 * The filters of the results, on the CollectionBar copied from Moonstone: content type and path always
 * in the bar, created date and modified date in Add filter. Each selector edits a draft; Apply and Enter
 * apply it, and the other ways to close the selector discard it.
 */
export const FilterBar = ({filters, nodeTypes, siteKey, language, locale, onChange}: FilterBarProps) => {
    const {t} = useTranslation('search-and-replace');
    const [draft, setDraftState] = useState<SearchFiltersValue>({});
    // A selector closes in the same event that sets its last value: the close reads the draft from here
    const draftRef = useRef<SearchFiltersValue>({});
    const filtersRef = useRef(filters);
    filtersRef.current = filters;

    const setDraft = (next: SearchFiltersValue) => {
        draftRef.current = next;
        setDraftState(next);
    };

    const editDraft = (changes: SearchFiltersValue) => setDraft({...draftRef.current, ...changes});

    const withFields = (key: FilterKey, values: SearchFiltersValue) => {
        const next: SearchFiltersValue = {...filtersRef.current};
        FIELDS[key].forEach(field => {
            const value = values[field];
            if (Array.isArray(value) ? value.length > 0 : value?.trim()) {
                (next as Record<string, unknown>)[field] = Array.isArray(value) ? value : value?.trim();
            } else {
                delete next[field];
            }
        });
        return next;
    };

    const commit = (next: SearchFiltersValue) => {
        if (JSON.stringify(next) !== JSON.stringify(filtersRef.current)) {
            onChange(next);
        }
    };

    const apply = (key: FilterKey) => {
        commit(withFields(key, draftRef.current));
        setDraft({});
    };

    const openPicker = globalThis.CE_API?.openPicker;
    const pickPath = (close: () => void) => {
        // The picker dialog opens below the selector, so the selector closes first, without its draft
        setDraft(fieldsOf(filtersRef.current, 'path'));
        close();
        openPicker?.({
            type: 'editorial',
            site: siteKey,
            lang: language,
            setValue: ([node]) => {
                if (node?.path) {
                    commit(withFields('path', {path: node.path}));
                }
            }
        });
    };

    const nodeTypesLabel = (values: ReadonlyArray<string> = []) => values
        .map(value => nodeTypes.find(option => option.value === value)?.label || value)
        .join(t('label.filterBar.valueSeparator'));

    const filter = (key: FilterKey, label: string, valueLabel: string, selector: CollectionBarFilter['selector']): CollectionBarFilter => ({
        key,
        label,
        valueLabel,
        selector,
        isDisplayedByDefault: DISPLAYED_BY_DEFAULT.includes(key),
        onClear: () => {
            setDraft({});
            commit(withFields(key, {}));
        },
        onClose: ({reason}) => {
            if (reason === 'applyButton' || reason === 'close') {
                apply(key);
            } else {
                setDraft({});
            }
        }
    });

    const contentTypeSelector = (
        <ContentTypeSelector options={nodeTypes} values={draft.nodeTypes || []} onChange={values => editDraft({nodeTypes: values})}/>
    );
    const createdSelector = (
        <DateRangeSelector
            from={draft.createdAfter}
            to={draft.createdBefore}
            locale={locale}
            onChange={(createdAfter, createdBefore) => editDraft({createdAfter, createdBefore})}
        />
    );
    const modifiedSelector = (
        <DateRangeSelector
            from={draft.modifiedAfter}
            to={draft.modifiedBefore}
            locale={locale}
            onChange={(modifiedAfter, modifiedBefore) => editDraft({modifiedAfter, modifiedBefore})}
        />
    );
    const pathSelector = ({close}: {close: () => void}) => (
        <PathSelector
            value={draft.path}
            siteKey={siteKey}
            onChange={path => editDraft({path})}
            onApply={close}
            onPick={openPicker ? () => pickPath(close) : undefined}
        />
    );

    const collectionFilters = [
        filter('contentType', t('label.filterBar.contentType'), nodeTypesLabel(filters.nodeTypes), contentTypeSelector),
        filter('path', t('label.filterBar.path'), filters.path || '', pathSelector),
        filter('created', t('label.filterBar.created'), dateRangeLabel(t, filters.createdAfter, filters.createdBefore, locale), createdSelector),
        filter('modified', t('label.filterBar.modified'), dateRangeLabel(t, filters.modifiedAfter, filters.modifiedBefore, locale), modifiedSelector)
    ];

    return (
        <CollectionBar
            className={styles.filterBar}
            data-snr-role="filter-bar"
            filters={collectionFilters}
            i18n={{
                toolbarLabel: t('label.filterBar.toolbarLabel'),
                addFilter: t('label.filterBar.addFilter'),
                filterName: t('label.filterBar.filterName', {name: '{{name}}'}),
                clearFilter: t('label.filterBar.clearFilter', {name: '{{name}}'}),
                clearAll: t('label.filterBar.clearAll'),
                closeButton: t('label.filterBar.cancel'),
                applyButton: t('label.filterBar.apply')
            }}
            onClearAll={() => {
                setDraft({});
                commit({});
            }}
            onOpenFilterChange={key => {
                if (key && key in FIELDS) {
                    setDraft(fieldsOf(filtersRef.current, key as FilterKey));
                }
            }}
        />
    );
};

export default FilterBar;
