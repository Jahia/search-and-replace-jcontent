import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import type {MouseEvent} from 'react';
import {useTranslation} from 'react-i18next';
import {Button, DataTable, Pagination, Tooltip, Typography, Visibility} from '@jahia/moonstone';
import type {DataTableColumn, SortDirection} from '@jahia/moonstone/DataTable';
import {DisplayAction} from '@jahia/ui-extender';
import {ButtonRendererNoLabel} from '@jahia/jcontent';
import dayjs from 'dayjs';
import styles from './ResultsTable.module.scss';
import {excerptAround, htmlToText, isHtmlContent, renderHighlightedText} from '../utils/highlight.utils.tsx';
import {buildParentLink} from '../utils/links.utils.ts';
import {ROW_ACTIONS_MENU} from '../rowActions/RowActions.register.tsx';
import {isResultSortKey, sortResults} from '../utils/sort.utils.ts';
import {selectionCountsOf, selectionLineOf} from '../utils/selection.utils.ts';
import {SelectionLine} from './SelectionLine.tsx';
import {PublicationStatusBadge} from './PublicationStatusBadge.tsx';
import {LockBadge, WorkInProgressBadge} from './ItemStateBadges.tsx';
import {COLUMN_LABEL_KEYS, RESULT_COLUMNS} from '../utils/columns.utils.ts';
import type {ResultSortKey} from '../utils/sort.utils.ts';
import type {ResultColumn} from '../utils/columns.utils.ts';
import type {NotReplaceableReason, ResultRow, SearchOptions} from '../SearchAndReplace.types.ts';

const DEFAULT_ITEMS_PER_PAGE = 100;
const ITEMS_PER_PAGE_OPTIONS = [25, 50, 100, 200];
// Widths in px, padding included. A short column shows its whole header, with its sort arrow, and its values.
const DATATABLE_SELECTION_WIDTH = 48;
const ACTIONS_WIDTH = 92;
const PROPERTY_WIDTH = 120;
const INTERNATIONALIZED_WIDTH = 168;
const CONTENT_TYPE_WIDTH = 160;
const MODIFIED_WIDTH = 140;
const CREATED_WIDTH = MODIFIED_WIDTH;
const isFrench = (language?: string) => Boolean(language?.startsWith('fr'));
// The whole badge of the longest label, "Marked for deletion" (136 px) or "Marqué pour suppression" (168 px), and its padding
const statusWidthOf = (language?: string) => (isFrench(language) ? 200 : 168);
// The whole badge of "Locked by me" (137 px) or "Verrouillé par moi" (159 px), padding included
const lockWidthOf = (language?: string) => (isFrench(language) ? 160 : 144);
// The header "Work in progress" with its sort arrow (164 px), wider than every badge and than "Travail en cours"
const WORK_IN_PROGRESS_WIDTH = 168;

type LongColumn = 'displayName' | 'path' | 'value';
type ShortColumn = Exclude<ResultColumn, LongColumn>;

const SHORT_WIDTHS: Record<ShortColumn, (language?: string) => number> = {
    property: () => PROPERTY_WIDTH,
    internationalized: () => INTERNATIONALIZED_WIDTH,
    nodeTypeLabel: () => CONTENT_TYPE_WIDTH,
    publicationStatus: statusWidthOf,
    lockStatus: lockWidthOf,
    workInProgress: () => WORK_IN_PROGRESS_WIDTH,
    created: () => CREATED_WIDTH,
    lastModified: () => MODIFIED_WIDTH
};

// Name, Path and Match share what the other columns leave, each in proportion to its minimum: about 20 characters
// of a name, the last 45 characters of a path, and a match with its context under its helper line
const LONG_MINIMUMS: Record<LongColumn, number> = {displayName: 168, path: 280, value: 260};
const isLongColumn = (column: ResultColumn): column is LongColumn => column in LONG_MINIMUMS;

interface ColumnWidths {
    /** The width of the shown short columns, the checkbox and the row actions */
    readonly fixed: number;
    /** The width the shown long columns need */
    readonly longMinimum: number;
    /** The minimum of the widest shown long column */
    readonly widestLong: number;
}

const columnWidthsOf = (shownColumns: ReadonlyArray<ResultColumn>, language?: string): ColumnWidths => {
    const long = shownColumns.filter(isLongColumn).map(column => LONG_MINIMUMS[column]);
    const short = shownColumns.filter((column): column is ShortColumn => !isLongColumn(column)).map(column => SHORT_WIDTHS[column](language));
    return {
        fixed: DATATABLE_SELECTION_WIDTH + ACTIONS_WIDTH + short.reduce((sum, width) => sum + width, 0),
        longMinimum: long.reduce((sum, width) => sum + width, 0),
        widestLong: Math.max(0, ...long)
    };
};

// 100cqw is the width of the scroll box, which the rows may overflow: the long columns reach their minimum at the same width
const longWidth = (widths: ColumnWidths, column: LongColumn) => {
    const minimum = LONG_MINIMUMS[column];
    return `max(${minimum}px, (100cqw - ${widths.fixed}px) * ${minimum / widths.longMinimum})`;
};

const px = (value: number) => `${value}px`;
// A click in the actions cell, or in its menu, which React bubbles through the portal, does not select the row
const stopRowClick = (event: MouseEvent) => event.stopPropagation();

const canSelectRow = (row: {original: ResultRow}) => row.original.replaceable;

// Keys that name no row: TanStack shows a dash while it holds fewer keys than the table has rows, greyed rows included
const FILLER_KEY = 'snr-filler-';

/**
 * The selection DataTable gets: the selected rows of this page only, so its header checkbox shows this page
 * (tick, dash, empty) and its click acts on this page. Once every row of the page that can be replaced is
 * selected, keys that name no row make up the count of the greyed rows, so the box shows a tick.
 */
const pageSelectionOf = (pageRows: ResultRow[], selection: ReadonlySet<string>) => {
    const selectable = pageRows.filter(row => row.replaceable);
    const selected = selectable.filter(row => selection.has(row.id)).map(row => row.id);
    if (selected.length === 0 || selected.length < selectable.length) {
        return selected;
    }

    return [...selected, ...Array.from({length: pageRows.length - selected.length}, (_, index) => `${FILLER_KEY}${index}`)];
};

const formatDate = (value: string | null | undefined) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '');

type ScrollMode = 'fits' | 'scrolls' | 'scrolls-pinned';

/**
 * How the box of the table shows its columns, from its width. It scrolls only when it is narrower than the
 * minimum width of the columns: a box that scrolls holds the sticky header of the table, which otherwise
 * sticks to the page. The actions stay pinned at its right edge only while the rest of the box still shows
 * the widest column.
 */
const useScrollMode = (minimumWidth: number, widestLongColumn: number) => {
    const ref = useRef<HTMLDivElement>(null);
    const [mode, setMode] = useState<ScrollMode>('fits');

    // Before the first paint, so a narrow box never shows its columns squeezed for a frame
    useLayoutEffect(() => {
        const box = ref.current;
        if (!box) {
            return undefined;
        }

        // The width of the border box: a vertical scrollbar of the box does not change the answer
        const update = () => {
            const width = box.getBoundingClientRect().width;
            if (width >= minimumWidth) {
                setMode('fits');
            } else {
                setMode(width >= ACTIONS_WIDTH + widestLongColumn ? 'scrolls-pinned' : 'scrolls');
            }
        };

        update();
        const observer = new ResizeObserver(update);
        observer.observe(box);
        return () => observer.disconnect();
    }, [minimumWidth, widestLongColumn]);

    return {ref, mode};
};

interface MatchValueProps {
    readonly value?: string | null;
    readonly searchTerm: string;
    readonly options: SearchOptions;
}

const MatchValue = ({value, searchTerm, options}: MatchValueProps) => {
    const text = isHtmlContent(value) ? htmlToText(value) : (value || '');

    return (
        <Typography variant="caption" component="span">
            {renderHighlightedText(excerptAround(text, searchTerm, options), searchTerm, styles.highlight, options)}
        </Typography>
    );
};

const REASON_KEYS: Record<NotReplaceableReason, string> = {
    NOT_A_TEXT_FIELD: 'label.reasonNotATextField',
    DIFFERENT_SPELLING: 'label.reasonDifferentSpelling',
    SYSTEM_NAME: 'label.reasonSystemName',
    REFERENCE: 'label.reasonReference',
    MISSING_LINK_TARGET: 'label.reasonMissingLinkTarget',
    PUBLICATION_WORKFLOW: 'label.reasonPublicationWorkflow',
    MARKED_FOR_DELETION: 'label.reasonMarkedForDeletion',
    LOCKED: 'label.reasonLocked',
    LOCKED_BY_ME: 'label.reasonLockedByMe'
};

const reasonKey = (row: ResultRow) => REASON_KEYS[row.notReplaceableReason || 'NOT_A_TEXT_FIELD'];

interface OpenInSidePanelButtonProps {
    readonly onClick: () => void;
}

const OpenInSidePanelButton = ({onClick}: OpenInSidePanelButtonProps) => {
    const {t} = useTranslation('search-and-replace');
    const label = t('label.rowActions.openInSidePanel');

    return (
        <Tooltip label={label}>
            <Button
                className={styles.openInSidePanel}
                variant="ghost"
                size="big"
                icon={<Visibility/>}
                aria-label={label}
                data-snr-role="open-in-side-panel"
                onClick={onClick}
            />
        </Tooltip>
    );
};

interface MatchCellProps {
    readonly row: ResultRow;
    readonly searchTerm: string;
    readonly options: SearchOptions;
}

const MatchCell = ({row, searchTerm, options}: MatchCellProps) => {
    const {t} = useTranslation('search-and-replace');
    const value = <MatchValue value={row.value} searchTerm={searchTerm} options={options}/>;

    if (row.replaceable && !row.insideWord) {
        return value;
    }

    if (row.replaceable) {
        // A replacement changes the term inside a longer word too, such as "dwarve" in "Dwarves"
        return (
            <span className={styles.match}>
                <Typography isItalic variant="caption" component="span" data-snr-role="inside-word">{t('label.insideWord')}</Typography>
                {value}
            </span>
        );
    }

    return (
        <span className={`${styles.match} ${styles.readOnly}`}>
            <Typography isItalic variant="caption" component="span">{t(reasonKey(row))}</Typography>
            {value}
        </span>
    );
};

interface ResultsTableProps {
    readonly rows: ResultRow[];
    /** The columns to show, in the order of the table; Name and Match are always among them */
    readonly shownColumns: ReadonlyArray<ResultColumn>;
    readonly searchTerm: string;
    readonly options: SearchOptions;
    readonly selectedLanguage?: string;
    readonly siteKey?: string;
    readonly selectedRows: string[];
    readonly previewedRowId?: string;
    readonly onSelectionChange: (selection: string[]) => void;
    readonly onOpenSidePanel?: (row: ResultRow) => void;
}

export const ResultsTable = ({rows, shownColumns, searchTerm, options, selectedLanguage, siteKey, selectedRows, previewedRowId, onSelectionChange, onOpenSidePanel}: ResultsTableProps) => {
    const {t, i18n} = useTranslation('search-and-replace');
    const language = i18n.language;
    const [sortBy, setSortBy] = useState<ResultSortKey>('displayName');
    const [sortDirection, setSortDirection] = useState<SortDirection>('ascending');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(DEFAULT_ITEMS_PER_PAGE);
    const collator = useMemo(() => new Intl.Collator(selectedLanguage?.replace('_', '-'), {numeric: true, sensitivity: 'base'}), [selectedLanguage]);
    const sortedRows = useMemo(() => sortResults(rows, sortBy, sortDirection, collator), [rows, sortBy, sortDirection, collator]);
    const page = Math.min(currentPage, Math.max(1, Math.ceil(sortedRows.length / itemsPerPage)));
    const pageRows = useMemo(() => sortedRows.slice((page - 1) * itemsPerPage, page * itemsPerPage), [sortedRows, page, itemsPerPage]);
    const replaceableIds = useMemo(() => new Set(rows.filter(row => row.replaceable).map(row => row.id)), [rows]);
    const selection = useMemo(() => new Set(selectedRows), [selectedRows]);
    const tableSelection = useMemo(() => pageSelectionOf(pageRows, selection), [pageRows, selection]);
    const counts = selectionCountsOf(rows, pageRows, selection, sortedRows.length <= itemsPerPage);
    const tableAreaRef = useRef<HTMLDivElement>(null);
    const widths = useMemo(() => columnWidthsOf(shownColumns, language), [shownColumns, language]);
    const scrollBox = useScrollMode(widths.fixed + widths.longMinimum, widths.widestLong);
    const selectPageLabel = t('label.selection.selectPage');

    useEffect(() => {
        setCurrentPage(1);
    }, [rows]);

    // A hidden column no longer sorts the rows: they go back to the order by name
    useEffect(() => {
        if (!shownColumns.includes(sortBy)) {
            setSortBy('displayName');
            setSortDirection('ascending');
            setCurrentPage(1);
        }
    }, [shownColumns, sortBy]);

    const handleSortChange = useCallback((key: ResultSortKey, direction: SortDirection) => {
        setSortBy(key);
        setSortDirection(direction);
        setCurrentPage(1);
    }, []);

    // DataTable answers with the selection of this page: the rows of the other pages stay as they are
    const handleSelectionChange = useCallback((pageSelection: string[]) => {
        const pageIds = new Set(pageRows.map(row => row.id));
        onSelectionChange([
            ...selectedRows.filter(id => !pageIds.has(id)),
            ...pageSelection.filter(id => pageIds.has(id) && replaceableIds.has(id))
        ]);
    }, [onSelectionChange, selectedRows, pageRows, replaceableIds]);

    const handleSelectAll = useCallback(
        () => onSelectionChange(rows.filter(row => row.replaceable).map(row => row.id)),
        [onSelectionChange, rows]
    );

    const handleClearSelection = useCallback(() => onSelectionChange([]), [onSelectionChange]);

    // DataTable gives its header checkbox no name and cannot disable it: it is set on the element after each render
    useEffect(() => {
        const headerCheckbox = tableAreaRef.current?.querySelector<HTMLInputElement>('thead input[type=checkbox]');
        if (headerCheckbox) {
            headerCheckbox.setAttribute('aria-label', selectPageLabel);
            headerCheckbox.disabled = counts.pageSelectable === 0;
        }
    });

    const columns = useMemo((): Array<DataTableColumn<ResultRow>> => [
        {
            key: 'displayName',
            label: t(COLUMN_LABEL_KEYS.displayName),
            width: longWidth(widths, 'displayName'),
            isSortable: true,
            render: ({data}) => (
                <Typography isNowrap variant="body" weight="bold" title={data.displayName || data.name}>
                    {data.displayName || data.name}
                </Typography>
            )
        },
        {
            key: 'property',
            label: t(COLUMN_LABEL_KEYS.property),
            width: px(PROPERTY_WIDTH),
            isSortable: true,
            render: ({data}) => (
                <Typography isNowrap variant="caption" weight="bold" title={data.property}>
                    {data.notReplaceableReason === 'SYSTEM_NAME' ? t('label.systemName') : data.property}
                </Typography>
            )
        },
        {
            key: 'internationalized',
            label: t(COLUMN_LABEL_KEYS.internationalized),
            width: px(INTERNATIONALIZED_WIDTH),
            isSortable: true,
            render: ({data}) => (
                <Typography
                    isNowrap
                    variant="caption"
                    title={data.internationalized === 'shared' ? t('label.sharedFieldHint') : undefined}
                    data-snr-role="internationalized"
                >
                    {t(data.internationalized === 'shared' ? 'label.shared' : 'label.i18n')}
                </Typography>
            )
        },
        {
            key: 'nodeTypeLabel',
            label: t(COLUMN_LABEL_KEYS.nodeTypeLabel),
            width: px(CONTENT_TYPE_WIDTH),
            isSortable: true,
            render: ({data}) => (
                <Typography isNowrap variant="caption" title={data.nodeType}>
                    {data.nodeTypeLabel || data.nodeType}
                </Typography>
            )
        },
        {
            key: 'path',
            label: t(COLUMN_LABEL_KEYS.path),
            width: longWidth(widths, 'path'),
            isSortable: true,
            isScrollable: true,
            cellProps: {'data-snr-column': 'path'},
            render: ({data}) => (
                <Typography isNowrap variant="caption" className={styles.path} title={data.path}>
                    <span className={styles.pathText}>{data.path}</span>
                </Typography>
            )
        },
        {
            key: 'publicationStatus',
            label: t(COLUMN_LABEL_KEYS.publicationStatus),
            width: px(statusWidthOf(language)),
            isSortable: true,
            render: ({data}) => <PublicationStatusBadge status={data.publicationStatus}/>
        },
        {
            key: 'lockStatus',
            label: t(COLUMN_LABEL_KEYS.lockStatus),
            width: px(lockWidthOf(language)),
            isSortable: true,
            render: ({data}) => <LockBadge status={data.lockStatus} kind={data.lockKind} owners={data.lockOwners}/>
        },
        {
            key: 'workInProgress',
            label: t(COLUMN_LABEL_KEYS.workInProgress),
            width: px(WORK_IN_PROGRESS_WIDTH),
            isSortable: true,
            render: ({data}) => <WorkInProgressBadge value={data.workInProgress} languages={data.workInProgressLanguages}/>
        },
        {
            key: 'created',
            label: t(COLUMN_LABEL_KEYS.created),
            width: px(CREATED_WIDTH),
            isSortable: true,
            render: ({data}) => <Typography variant="caption">{formatDate(data.created)}</Typography>
        },
        {
            key: 'lastModified',
            label: t(COLUMN_LABEL_KEYS.lastModified),
            width: px(MODIFIED_WIDTH),
            isSortable: true,
            render: ({data}) => <Typography variant="caption">{formatDate(data.lastModified)}</Typography>
        },
        {
            key: 'value',
            label: t(COLUMN_LABEL_KEYS.value),
            width: longWidth(widths, 'value'),
            isScrollable: true,
            render: ({data}) => <MatchCell row={data} searchTerm={searchTerm} options={options}/>
        },
        {
            // The eye and the three dots of the row. DataTable asks for a key of the row: the id names the row.
            key: 'id',
            label: '',
            width: px(ACTIONS_WIDTH),
            cellProps: {onClick: stopRowClick},
            render: ({data}) => (
                <div className={styles.rowActions}>
                    {onOpenSidePanel && <OpenInSidePanelButton onClick={() => onOpenSidePanel(data)}/>}
                    <DisplayAction
                        actionKey={ROW_ACTIONS_MENU}
                        path={data.path}
                        editConfig={{lang: selectedLanguage}}
                        parentLink={buildParentLink(data.parentContainerPath, siteKey, selectedLanguage)}
                        openSidePanel={onOpenSidePanel && (() => onOpenSidePanel(data))}
                        render={ButtonRendererNoLabel}
                        buttonProps={{variant: 'ghost', size: 'big', 'aria-label': t('label.rowActions.menu'), 'data-snr-role': 'row-actions'}}
                    />
                </div>
            )
        }
    ], [t, language, widths, siteKey, selectedLanguage, searchTerm, options, onOpenSidePanel]);

    // The shown columns in the order of RESULT_COLUMNS, then the row actions, which have no column to choose: the id names the row
    const shownTableColumns = useMemo(() => {
        const orderOf = (key: string) => (key === 'id' ? RESULT_COLUMNS.length : RESULT_COLUMNS.indexOf(key as ResultColumn));
        return columns
            .filter(column => column.key === 'id' || shownColumns.includes(column.key as ResultColumn))
            .sort((first, second) => orderOf(String(first.key)) - orderOf(String(second.key)));
    }, [columns, shownColumns]);

    return (
        <>
            <SelectionLine
                state={selectionLineOf(counts)}
                selectable={counts.selectable}
                isEveryRowSelectable={counts.selectable === rows.length}
                onSelectAll={handleSelectAll}
                onClear={handleClearSelection}
            />
            <div ref={tableAreaRef} className={styles.tableArea}>
                <div
                    ref={scrollBox.ref}
                    className={styles.scrollBox}
                    data-snr-role="results-scroll-box"
                    data-snr-scroll-mode={scrollBox.mode}
                    // A cell that the browser scrolls into view, for the focus or a find, stops left of the pinned actions
                    style={scrollBox.mode === 'scrolls-pinned' ? {scrollPaddingInlineEnd: px(ACTIONS_WIDTH)} : undefined}
                >
                    <DataTable
                        enableSorting
                        // DataTable hands enableSelection to TanStack's enableRowSelection, which also takes a test per row
                        enableSelection={canSelectRow as unknown as true}
                        enablePagination={false}
                        // On the table, not on the box: Chromium 118 did not restyle the cells when the attribute of the box, a
                        // container, changed before the first paint
                        className={scrollBox.mode === 'scrolls-pinned' ? `${styles.resultsTable} ${styles.pinnedActions}` : styles.resultsTable}
                        aria-label={t('label.resultsTable')}
                        primaryKey="id"
                        data={pageRows}
                        columns={shownTableColumns}
                        selection={tableSelection}
                        sortBy={sortBy}
                        sortDirection={sortDirection}
                        rowProps={({data}) => ({
                            ...(data.id === previewedRowId ? {isHighlighted: true, 'data-snr-previewed': 'true'} : {}),
                            ...(data.replaceable ? {} : {'data-snr-replaceable': 'false', title: t('label.notReplaceableRow', {reason: t(reasonKey(data))})})
                        })}
                        onSortChange={(key, direction) => {
                            if (isResultSortKey(key)) {
                                handleSortChange(key, direction);
                            }
                        }}
                        onChangeSelection={handleSelectionChange}
                    />
                </div>
                <Pagination
                    currentPage={page}
                    itemsPerPage={itemsPerPage}
                    itemsPerPageOptions={ITEMS_PER_PAGE_OPTIONS}
                    totalOfItems={sortedRows.length}
                    i18n={{itemsPerPage: t('label.itemsPerPage'), of: t('label.of')}}
                    onPageChange={setCurrentPage}
                    onItemsPerPageChange={size => {
                        setItemsPerPage(size);
                        setCurrentPage(1);
                    }}
                />
            </div>
        </>
    );
};
