import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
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
import type {ResultSortKey} from '../utils/sort.utils.ts';
import type {MatchOptions, NotReplaceableReason, ResultRow} from '../SearchAndReplace.types.ts';

const DEFAULT_ITEMS_PER_PAGE = 100;
const ITEMS_PER_PAGE_OPTIONS = [25, 50, 100, 200];
const DATATABLE_SELECTION_WIDTH = '48px';
const ACTIONS_WIDTH = '92px';
const DATA_WIDTH = `(100% - ${DATATABLE_SELECTION_WIDTH} - ${ACTIONS_WIDTH})`;
// A short column always shows its values, and its whole header from a 1600 px window on (1000 px of data)
const fit = (min: number, share: number, max: number) => `clamp(${min}px, ${DATA_WIDTH} * ${share}, ${max}px)`;
const PROPERTY_WIDTH = '120px';
const INTERNATIONALIZED_WIDTH = fit(112, 0.168, 168);
const CONTENT_TYPE_WIDTH = fit(132, 0.16, 160);
const MODIFIED_WIDTH = '140px';
// The whole badge of the longest label, "Marked for deletion" (136 px) or "Marqué pour suppression" (168 px), and its padding
const statusWidthOf = (language?: string) => (language?.startsWith('fr') ? '200px' : '168px');
// The long columns share what the short ones leave
const longWidth = (statusWidth: string) =>
    `(${DATA_WIDTH} - ${PROPERTY_WIDTH} - ${INTERNATIONALIZED_WIDTH} - ${CONTENT_TYPE_WIDTH} - ${statusWidth} - ${MODIFIED_WIDTH})`;
const width = (statusWidth: string, share: number) => `calc(${longWidth(statusWidth)} * ${share})`;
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

interface MatchValueProps {
    readonly value?: string | null;
    readonly searchTerm: string;
    readonly options: MatchOptions;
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
    LOCKED: 'label.reasonLocked'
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
    readonly options: MatchOptions;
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
    readonly searchTerm: string;
    readonly options: MatchOptions;
    readonly selectedLanguage?: string;
    readonly siteKey?: string;
    readonly selectedRows: string[];
    readonly previewedRowId?: string;
    readonly onSelectionChange: (selection: string[]) => void;
    readonly onOpenSidePanel?: (row: ResultRow) => void;
}

export const ResultsTable = ({rows, searchTerm, options, selectedLanguage, siteKey, selectedRows, previewedRowId, onSelectionChange, onOpenSidePanel}: ResultsTableProps) => {
    const {t, i18n} = useTranslation('search-and-replace');
    const statusWidth = statusWidthOf(i18n.language);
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
    const selectPageLabel = t('label.selection.selectPage');

    useEffect(() => {
        setCurrentPage(1);
    }, [rows]);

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
            label: t('label.name'),
            width: width(statusWidth, 0.32),
            isSortable: true,
            render: ({data}) => (
                <Typography isNowrap variant="body" weight="bold" title={data.displayName || data.name}>
                    {data.displayName || data.name}
                </Typography>
            )
        },
        {
            key: 'property',
            label: t('label.property'),
            width: PROPERTY_WIDTH,
            isSortable: true,
            render: ({data}) => (
                <Typography isNowrap variant="caption" weight="bold" title={data.property}>
                    {data.notReplaceableReason === 'SYSTEM_NAME' ? t('label.systemName') : data.property}
                </Typography>
            )
        },
        {
            key: 'internationalized',
            label: t('label.internationalized'),
            width: INTERNATIONALIZED_WIDTH,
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
            label: t('label.contentType'),
            width: CONTENT_TYPE_WIDTH,
            isSortable: true,
            render: ({data}) => (
                <Typography isNowrap variant="caption" title={data.nodeType}>
                    {data.nodeTypeLabel || data.nodeType}
                </Typography>
            )
        },
        {
            key: 'path',
            label: t('label.path'),
            width: width(statusWidth, 0.28),
            isSortable: true,
            render: ({data}) => <Typography isNowrap variant="caption" title={data.path}>{data.path}</Typography>
        },
        {
            key: 'publicationStatus',
            label: t('label.currentStatus'),
            width: statusWidth,
            isSortable: true,
            render: ({data}) => <PublicationStatusBadge status={data.publicationStatus}/>
        },
        {
            key: 'lastModified',
            label: t('label.modified'),
            width: MODIFIED_WIDTH,
            isSortable: true,
            render: ({data}) => <Typography variant="caption">{formatDate(data.lastModified)}</Typography>
        },
        {
            key: 'value',
            label: t('label.match'),
            width: width(statusWidth, 0.4),
            isScrollable: true,
            render: ({data}) => <MatchCell row={data} searchTerm={searchTerm} options={options}/>
        },
        {
            // The eye and the three dots of the row. DataTable asks for a key of the row: the id names the row.
            key: 'id',
            label: '',
            width: ACTIONS_WIDTH,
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
    ], [t, statusWidth, siteKey, selectedLanguage, searchTerm, options, onOpenSidePanel]);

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
                <DataTable
                    enableSorting
                    // DataTable hands enableSelection to TanStack's enableRowSelection, which also takes a test per row
                    enableSelection={canSelectRow as unknown as true}
                    enablePagination={false}
                    className={styles.resultsTable}
                    aria-label={t('label.resultsTable')}
                    primaryKey="id"
                    data={pageRows}
                    columns={columns}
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
