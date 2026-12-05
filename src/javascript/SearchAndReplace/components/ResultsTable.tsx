import {useCallback, useEffect, useMemo, useState} from 'react';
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
import {sortResults} from '../utils/sort.utils.ts';
import type {ResultSortKey} from '../utils/sort.utils.ts';
import type {NotReplaceableReason, ResultRow} from '../SearchAndReplace.types.ts';

const DEFAULT_ITEMS_PER_PAGE = 100;
const ITEMS_PER_PAGE_OPTIONS = [25, 50, 100, 200];
// The selection column (48 px inside DataTable) and the actions column have fixed widths; the data columns share the rest.
// The actions column holds two big icon buttons of 32 px: the eye and the three dots
const ACTIONS_WIDTH = '92px';
const DATA_WIDTH = `(100% - 48px - ${ACTIONS_WIDTH})`;
const width = (share: number) => `calc(${DATA_WIDTH} * ${share})`;
// A click in the actions cell, or in its menu, which React bubbles through the portal, does not select the row
const stopRowClick = (event: MouseEvent) => event.stopPropagation();

const canSelectRow = (row: {original: ResultRow}) => row.original.replaceable;

interface MatchValueProps {
    readonly value?: string | null;
    readonly searchTerm: string;
    readonly matchCase: boolean;
    readonly keyPrefix: string;
}

/** A matching value on one line, as text, from a little before the first match. */
const MatchValue = ({value, searchTerm, matchCase, keyPrefix}: MatchValueProps) => {
    const text = isHtmlContent(value) ? htmlToText(value) : (value || '');

    return (
        <Typography variant="caption" component="span">
            {renderHighlightedText(excerptAround(text, searchTerm, matchCase), searchTerm, styles.highlight, keyPrefix, matchCase)}
        </Typography>
    );
};

const REASON_KEYS: Record<NotReplaceableReason, string> = {
    NOT_A_TEXT_FIELD: 'label.reasonNotATextField',
    DIFFERENT_SPELLING: 'label.reasonDifferentSpelling',
    SYSTEM_NAME: 'label.reasonSystemName',
    REFERENCE: 'label.reasonReference',
    MISSING_LINK_TARGET: 'label.reasonMissingLinkTarget'
};

const reasonKey = (row: ResultRow) => REASON_KEYS[row.notReplaceableReason || 'NOT_A_TEXT_FIELD'];

interface OpenInSidePanelButtonProps {
    readonly onClick: () => void;
}

/**
 * The eye of a row, as jContent's lists show it on the row under the pointer: a ghost icon button with a
 * tooltip. The stylesheet shows it; transparent until then, it keeps its place.
 */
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

/**
 * The matching text of one row, on its one line. A property the replacement never changes shows,
 * muted, why before its text. The cell scrolls on hover.
 */
interface MatchCellProps {
    readonly row: ResultRow;
    readonly searchTerm: string;
    readonly matchCase: boolean;
}

const MatchCell = ({row, searchTerm, matchCase}: MatchCellProps) => {
    const {t} = useTranslation('search-and-replace');

    if (row.replaceable) {
        return <MatchValue value={row.value} searchTerm={searchTerm} matchCase={matchCase} keyPrefix={row.id}/>;
    }

    return (
        <span className={`${styles.match} ${styles.readOnly}`}>
            <Typography isItalic variant="caption" component="span">{t(reasonKey(row))}</Typography>
            <MatchValue value={row.value} searchTerm={searchTerm} matchCase={matchCase} keyPrefix={row.id}/>
        </span>
    );
};

/**
 * Results of a search, one row per matching property, in a Moonstone DataTable as jContent's tables:
 * selection, sortable columns, at the end of each row an eye that opens the side panel and a menu of
 * actions, and the Moonstone Pagination under the table. The table sorts and pages on the client.
 */
interface ResultsTableProps {
    readonly rows: ResultRow[];
    readonly searchTerm: string;
    /** Whether the search kept the case of the term: the highlight follows it */
    readonly matchCase: boolean;
    readonly selectedLanguage?: string;
    readonly siteKey?: string;
    readonly selectedRows: string[];
    /** The row whose eye or menu opened jContent's side panel, while it shows that item: highlighted, its eye stays */
    readonly previewedRowId?: string;
    readonly onSelectionChange: (selection: string[]) => void;
    /** Undefined when jContent does not export its side panel: the menu then has no such action */
    readonly onOpenSidePanel?: (row: ResultRow) => void;
}

export const ResultsTable = ({rows, searchTerm, matchCase, selectedLanguage, siteKey, selectedRows, previewedRowId, onSelectionChange, onOpenSidePanel}: ResultsTableProps) => {
    const {t} = useTranslation('search-and-replace');
    const [sortBy, setSortBy] = useState<ResultSortKey>('displayName');
    const [sortDirection, setSortDirection] = useState<SortDirection>('ascending');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(DEFAULT_ITEMS_PER_PAGE);
    const collator = useMemo(() => new Intl.Collator(selectedLanguage?.replace('_', '-'), {numeric: true, sensitivity: 'base'}), [selectedLanguage]);
    const sortedRows = useMemo(() => sortResults(rows, sortBy, sortDirection, collator), [rows, sortBy, sortDirection, collator]);
    // A page past the end, once the rows shrank, shows the last page
    const page = Math.min(currentPage, Math.max(1, Math.ceil(sortedRows.length / itemsPerPage)));
    const pageRows = useMemo(() => sortedRows.slice((page - 1) * itemsPerPage, page * itemsPerPage), [sortedRows, page, itemsPerPage]);
    const replaceableIds = useMemo(() => new Set(rows.filter(row => row.replaceable).map(row => row.id)), [rows]);

    // A new search or filter starts on the first page
    useEffect(() => {
        setCurrentPage(1);
    }, [rows]);

    // A new order starts on the first page: page 3 of one order says nothing about page 3 of another
    const handleSortChange = useCallback((key: ResultSortKey, direction: SortDirection) => {
        setSortBy(key);
        setSortDirection(direction);
        setCurrentPage(1);
    }, []);

    // A row the replacement never changes is greyed out, cannot be selected, and is dropped here too
    const handleSelectionChange = useCallback(
        (selection: string[]) => onSelectionChange(selection.filter(id => replaceableIds.has(id))),
        [onSelectionChange, replaceableIds]
    );
    const formatDate = useCallback((value: string | null | undefined) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm') : ''), []);

    const columns = useMemo((): Array<DataTableColumn<ResultRow>> => [
        {
            key: 'displayName',
            label: t('label.name'),
            width: width(0.18),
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
            width: width(0.12),
            isSortable: true,
            // The system name is no property an editor knows: the row names it as jContent does
            render: ({data}) => (
                <Typography isNowrap variant="caption" weight="bold" title={data.property}>
                    {data.notReplaceableReason === 'SYSTEM_NAME' ? t('label.systemName') : data.property}
                </Typography>
            )
        },
        {
            key: 'nodeTypeLabel',
            label: t('label.contentType'),
            width: width(0.12),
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
            width: width(0.2),
            isSortable: true,
            render: ({data}) => <Typography isNowrap variant="caption" title={data.path}>{data.path}</Typography>
        },
        {
            key: 'lastModified',
            label: t('label.modified'),
            width: width(0.1),
            isSortable: true,
            render: ({data}) => <Typography variant="caption">{formatDate(data.lastModified)}</Typography>
        },
        {
            key: 'value',
            label: t('label.match'),
            width: width(0.28),
            isScrollable: true,
            render: ({data}) => <MatchCell row={data} searchTerm={searchTerm} matchCase={matchCase}/>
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
                        // Content Editor opens in the language of the search, where the match is
                        editConfig={{lang: selectedLanguage}}
                        parentLink={buildParentLink(data.parentContainerPath, siteKey, selectedLanguage)}
                        openSidePanel={onOpenSidePanel && (() => onOpenSidePanel(data))}
                        render={ButtonRendererNoLabel}
                        buttonProps={{variant: 'ghost', size: 'big', 'aria-label': t('label.rowActions.menu'), 'data-snr-role': 'row-actions'}}
                    />
                </div>
            )
        }
    ], [t, siteKey, selectedLanguage, searchTerm, matchCase, formatDate, onOpenSidePanel]);

    // The Moonstone Pagination under the table, apart from it, as in jContent and browse-content-types
    return (
        <>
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
                selection={selectedRows}
                sortBy={sortBy}
                sortDirection={sortDirection}
                rowProps={({data}) => ({
                    ...(data.id === previewedRowId ? {isHighlighted: true, 'data-snr-previewed': 'true'} : {}),
                    ...(data.replaceable ? {} : {'data-snr-replaceable': 'false', title: t('label.notReplaceableRow', {reason: t(reasonKey(data))})})
                })}
                onSortChange={(key, direction) => handleSortChange(key as ResultSortKey, direction)}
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
        </>
    );
};

export default ResultsTable;
