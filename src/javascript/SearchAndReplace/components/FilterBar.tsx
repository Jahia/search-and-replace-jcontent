import {useEffect, useRef, useState} from 'react';
import type {KeyboardEvent, RefObject} from 'react';
import {useTranslation} from 'react-i18next';
import type {TFunction} from 'i18next';
import {Button, CheckboxGroup, CheckboxItem, DateTimeInput, FolderOpen, Input, SearchInput, Typography} from '@jahia/moonstone';
import {CollectionBar} from '../../vendor/moonstone/CollectionBar/index.ts';
import type {CollectionBarFilter} from '../../vendor/moonstone/CollectionBar/index.ts';
import type {PublicationStatus, SearchFiltersValue} from '../SearchAndReplace.types.ts';
import {sameFilters} from '../utils/filters.utils.ts';
import styles from './FilterBar.module.scss';

export interface NodeTypeOption {
    value: string;
    label: string;
}

type FilterKey = 'contentType' | 'created' | 'modified' | 'path' | 'publicationStatus';
type FilterField = keyof SearchFiltersValue;

const FIELDS: Record<FilterKey, FilterField[]> = {
    contentType: ['nodeTypes'],
    created: ['createdAfter', 'createdBefore'],
    modified: ['modifiedAfter', 'modifiedBefore'],
    path: ['path'],
    publicationStatus: ['publicationStatuses']
};

const DISPLAYED_BY_DEFAULT: ReadonlyArray<FilterKey> = ['contentType', 'path', 'publicationStatus'];

const PUBLICATION_STATUSES: ReadonlyArray<PublicationStatus> = ['NEVER_PUBLISHED', 'UNPUBLISHED', 'MARKED_FOR_DELETION', 'PUBLISHED', 'MODIFIED'];

const SEARCH_FROM = 12;

// The overlay that an open selector lays over the page, a class of the CollectionBar
const SELECTOR_OVERLAY = '.moonstone-collectionBar_overlay';

const isOnSelectorOverlay = (event: MouseEvent) => event.target instanceof Element && Boolean(event.target.closest(SELECTOR_OVERLAY));

const isOver = (element: Element, event: MouseEvent) => {
    const box = element.getBoundingClientRect();
    return event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
};

export const useClickThroughSelectorOverlay = (control: RefObject<HTMLElement>) => {
    useEffect(() => {
        const isOverControl = (event: MouseEvent) => {
            const element = control.current;
            return element !== null && isOnSelectorOverlay(event) && isOver(element, event);
        };

        let pressedOverControl = false;
        const handlePointerDown = (event: PointerEvent) => {
            pressedOverControl = isOverControl(event);
        };

        const handleClick = (event: MouseEvent) => {
            if (pressedOverControl && isOverControl(event)) {
                control.current?.click();
            }

            pressedOverControl = false;
        };

        // Capture: the click reaches this listener whatever stops it on the way
        document.addEventListener('pointerdown', handlePointerDown, true);
        document.addEventListener('click', handleClick, true);
        return () => {
            document.removeEventListener('pointerdown', handlePointerDown, true);
            document.removeEventListener('click', handleClick, true);
        };
    }, [control]);
};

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
    readonly hasLoadError: boolean;
    readonly values: ReadonlyArray<string>;
    readonly onChange: (values: string[]) => void;
}

const ContentTypeSelector = ({options, hasLoadError, values, onChange}: ContentTypeSelectorProps) => {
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
            {hasLoadError && (
                <Typography variant="caption" color="danger" data-snr-role="content-types-error">{t('label.filterBar.contentTypesError')}</Typography>
            )}
            {shown.length === 0 && !hasLoadError && (
                <Typography variant="caption">{t('label.filterBar.noContentType')}</Typography>
            )}
            {shown.length > 0 && (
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

interface PublicationStatusSelectorProps {
    readonly values: ReadonlyArray<PublicationStatus>;
    readonly onChange: (values: PublicationStatus[]) => void;
}

const PublicationStatusSelector = ({values, onChange}: PublicationStatusSelectorProps) => {
    const {t} = useTranslation('search-and-replace');

    return (
        <div className={styles.selectorFields}>
            <div className={styles.choiceOptions} role="group" aria-label={t('label.filterBar.publicationStatus')}>
                <CheckboxGroup
                    name="snr-filter-publication-status"
                    onChange={(_event, value, checked) => {
                        const status = value as PublicationStatus;
                        onChange(checked ? [...values, status] : values.filter(candidate => candidate !== status));
                    }}
                >
                    {PUBLICATION_STATUSES.map(status => (
                        <CheckboxItem
                            key={status}
                            id={`snr-filter-publication-status-${status}`}
                            value={status}
                            label={t(`label.filterBar.publicationStatuses.${status}`)}
                            checked={values.includes(status)}
                        />
                    ))}
                </CheckboxGroup>
            </div>
            <Typography variant="caption">{t('label.filterBar.publicationStatusHint')}</Typography>
        </div>
    );
};

interface DateRangeSelectorProps {
    readonly from?: string;
    readonly to?: string;
    readonly locale: string;
    readonly onChange: (from: string | undefined, to: string | undefined) => void;
}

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
    readonly onEnter: () => void;
    readonly onPick?: () => void;
}

const PathSelector = ({value, siteKey, onChange, onEnter, onPick}: PathSelectorProps) => {
    const {t} = useTranslation('search-and-replace');
    const [text, setText] = useState(value || '');

    return (
        <div className={styles.pathSelector}>
            <Input
                className={styles.selectorControl}
                aria-label={t('label.filterBar.path')}
                placeholder={t('label.filterBar.pathPlaceholder', {example: `/sites/${siteKey}/home`, interpolation: {escapeValue: false}})}
                value={text}
                onChange={event => {
                    setText(event.target.value);
                    onChange(event.target.value);
                }}
                onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                    if (event.key === 'Enter') {
                        event.preventDefault();
                        onEnter();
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
    readonly hasNodeTypesError: boolean;
    readonly siteKey: string;
    /** The content language, for the picker */
    readonly language: string;
    /** The language of the interface, for the dates */
    readonly locale: string;
    readonly onChange: (filters: SearchFiltersValue) => void;
}

export const FilterBar = ({filters, nodeTypes, hasNodeTypesError, siteKey, language, locale, onChange}: FilterBarProps) => {
    const {t} = useTranslation('search-and-replace');
    // The picker sets its path after the bar has rendered again: it reads the filters from here
    const filtersRef = useRef(filters);
    filtersRef.current = filters;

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
        if (!sameFilters(next, filtersRef.current)) {
            onChange(next);
        }
    };

    const edit = (key: FilterKey, values: SearchFiltersValue) => commit(withFields(key, values));

    const openPicker = globalThis.CE_API?.openPicker;
    const pickPath = (close: () => void) => {
        // The picker dialog opens below the selector, so the selector closes first
        close();
        openPicker?.({
            type: 'editorial',
            site: siteKey,
            lang: language,
            setValue: ([node]) => {
                if (node?.path) {
                    edit('path', {path: node.path});
                }
            }
        });
    };

    const nodeTypesLabel = (values: ReadonlyArray<string> = []) => values
        .map(value => nodeTypes.find(option => option.value === value)?.label || value)
        .join(t('label.filterBar.valueSeparator'));

    const publicationStatusesLabel = (values: ReadonlyArray<PublicationStatus> = []) => PUBLICATION_STATUSES
        .filter(status => values.includes(status))
        .map(status => t(`label.filterBar.publicationStatuses.${status}`))
        .join(t('label.filterBar.valueSeparator'));

    const filter = (key: FilterKey, label: string, valueLabel: string, selector: CollectionBarFilter['selector']): CollectionBarFilter => ({
        key,
        label,
        valueLabel,
        selector,
        isDisplayedByDefault: DISPLAYED_BY_DEFAULT.includes(key),
        onClear: () => edit(key, {})
    });

    const contentTypeSelector = (
        <ContentTypeSelector
            options={nodeTypes}
            hasLoadError={hasNodeTypesError}
            values={filters.nodeTypes || []}
            onChange={values => edit('contentType', {nodeTypes: values})}
        />
    );
    const publicationStatusSelector = (
        <PublicationStatusSelector
            values={filters.publicationStatuses || []}
            onChange={values => edit('publicationStatus', {publicationStatuses: values})}
        />
    );
    const createdSelector = (
        <DateRangeSelector
            from={filters.createdAfter}
            to={filters.createdBefore}
            locale={locale}
            onChange={(createdAfter, createdBefore) => edit('created', {createdAfter, createdBefore})}
        />
    );
    const modifiedSelector = (
        <DateRangeSelector
            from={filters.modifiedAfter}
            to={filters.modifiedBefore}
            locale={locale}
            onChange={(modifiedAfter, modifiedBefore) => edit('modified', {modifiedAfter, modifiedBefore})}
        />
    );
    const pathSelector = ({close}: {close: () => void}) => (
        <PathSelector
            value={filters.path}
            siteKey={siteKey}
            onChange={path => edit('path', {path})}
            onEnter={close}
            onPick={openPicker ? () => pickPath(close) : undefined}
        />
    );

    const collectionFilters = [
        filter('contentType', t('label.filterBar.contentType'), nodeTypesLabel(filters.nodeTypes), contentTypeSelector),
        filter('path', t('label.filterBar.path'), filters.path || '', pathSelector),
        filter('publicationStatus', t('label.filterBar.publicationStatus'), publicationStatusesLabel(filters.publicationStatuses), publicationStatusSelector),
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
                closeButton: t('label.filterBar.close')
            }}
            onClearAll={() => commit({})}
        />
    );
};
