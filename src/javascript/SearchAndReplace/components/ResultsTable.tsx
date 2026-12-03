import {useCallback, useEffect, useMemo, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {DataTable, Pagination, Typography} from '@jahia/moonstone';
import type {DataTableColumn, SortDirection} from '@jahia/moonstone/DataTable';
import dayjs from 'dayjs';
import styles from './ResultsTable.module.scss';
import {excerptAround, htmlToText, isHtmlContent, renderHighlightedText} from '../utils/highlight.utils.tsx';
import {sortResults} from '../utils/sort.utils.ts';
import type {ResultSortKey} from '../utils/sort.utils.ts';
import type {ResultRow} from '../SearchAndReplace.types.ts';

const DEFAULT_ITEMS_PER_PAGE = 100;
const ITEMS_PER_PAGE_OPTIONS = [25, 50, 100, 200];
// The selection column has a fixed width inside DataTable; the data columns share the rest.
const DATA_WIDTH = '(100% - 48px)';
const width = (share: number) => `calc(${DATA_WIDTH} * ${share})`;

/**
 * Builds the URL of the jContent screen that shows the parent page or content folder of a result.
 */
const buildParentLink = (parentContainerPath: string | null | undefined, siteKey: string | undefined, language: string | undefined) => {
    if (!parentContainerPath || !siteKey || !language) {
        return '';
    }

    const contextPath = window.contextJsParameters?.contextPath || '';
    const sitePrefix = `/sites/${siteKey}/`;
    const relativePath = (parentContainerPath.startsWith(sitePrefix) ?
        parentContainerPath.substring(sitePrefix.length) :
        parentContainerPath).replace(/^\/+|\/+$/g, '');
    const section = relativePath === 'contents' || relativePath.startsWith('contents/') ? 'content-folders' : 'pages';
    const suffix = relativePath ? `/${relativePath}` : '';

    return `${contextPath}/jahia/jcontent/${siteKey}/${language}/${section}${suffix}`;
};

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

const reasonKey = (row: ResultRow) => (row.notReplaceableReason === 'DIFFERENT_SPELLING' ?
    'label.reasonDifferentSpelling' :
    'label.reasonNotATextField');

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
 * selection, sortable columns, and the Moonstone Pagination under the table. The table sorts and pages
 * on the client.
 */
interface ResultsTableProps {
    readonly rows: ResultRow[];
    readonly searchTerm: string;
    /** Whether the search kept the case of the term: the highlight follows it */
    readonly matchCase: boolean;
    readonly selectedLanguage?: string;
    readonly siteKey?: string;
    readonly selectedRows: string[];
    readonly onSelectionChange: (selection: string[]) => void;
}

export const ResultsTable = ({rows, searchTerm, matchCase, selectedLanguage, siteKey, selectedRows, onSelectionChange}: ResultsTableProps) => {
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

    // DataTable cannot disable one checkbox: a row the replacement never changes is greyed out and dropped here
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
            render: ({data}) => (
                <Typography isNowrap variant="caption" weight="bold" title={data.property}>
                    {data.property}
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
            render: ({data}) => (
                <div className={styles.pathCell}>
                    <Typography isNowrap variant="caption" title={data.path}>{data.path}</Typography>
                    {data.parentContainerPath && (
                        <a
                            href={buildParentLink(data.parentContainerPath, siteKey, selectedLanguage)}
                            target="_blank"
                            rel="noreferrer"
                            className={styles.parentLink}
                        >
                            {t('label.openParentShort')}
                        </a>
                    )}
                </div>
            )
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
        }
    ], [t, siteKey, selectedLanguage, searchTerm, matchCase, formatDate]);

    // The Moonstone Pagination under the table, apart from it, as in jContent and browse-content-types
    return (
        <>
            <DataTable
                enableSelection
                enableSorting
                enablePagination={false}
                className={styles.resultsTable}
                aria-label={t('label.resultsTable')}
                primaryKey="id"
                data={pageRows}
                columns={columns}
                selection={selectedRows}
                sortBy={sortBy}
                sortDirection={sortDirection}
                rowProps={({data}) => (data.replaceable ?
                    {} :
                    {'data-snr-replaceable': 'false', title: t('label.notReplaceableRow', {reason: t(reasonKey(data))})})}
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
