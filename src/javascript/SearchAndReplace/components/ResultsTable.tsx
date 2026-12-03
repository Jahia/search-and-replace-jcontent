import {useCallback, useEffect, useMemo, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {Chip, DataTable, Pagination, Typography} from '@jahia/moonstone';
import type {DataTableColumn, SortDirection} from '@jahia/moonstone/DataTable';
import dayjs from 'dayjs';
import styles from './ResultsTable.module.scss';
import {excerptAround, htmlToText, isHtmlContent, renderHighlightedText} from '../utils/highlight.utils.tsx';
import {sortResults} from '../utils/sort.utils.ts';
import type {ResultSortKey} from '../utils/sort.utils.ts';
import type {MatchingProperty, SearchNode} from '../SearchAndReplace.types.ts';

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
    readonly keyPrefix: string;
}

/** A matching value on one line, as text, from a little before the first match. */
const MatchValue = ({value, searchTerm, keyPrefix}: MatchValueProps) => {
    const text = isHtmlContent(value) ? htmlToText(value) : (value || '');

    return (
        <Typography variant="caption" component="span">
            {renderHighlightedText(excerptAround(text, searchTerm), searchTerm, styles.highlight, keyPrefix)}
        </Typography>
    );
};

const reasonKey = (match: MatchingProperty) => (match.notReplaceableReason === 'DIFFERENT_SPELLING' ?
    'label.reasonDifferentSpelling' :
    'label.reasonNotATextField');

/** Tells whether a search result holds at least one property the replacement changes. */
export const isReplaceableNode = (node: SearchNode | null | undefined) => (node?.matchingProperties || []).some(match => match && match.replaceable);

/**
 * The matching properties of one result, on the one line of a table row: first those the replacement
 * changes, then, muted, those it never changes with the reason. The cell scrolls on hover.
 */
interface MatchesCellProps {
    readonly node: SearchNode;
    readonly searchTerm: string;
}

const MatchesCell = ({node, searchTerm}: MatchesCellProps) => {
    const {t} = useTranslation('search-and-replace');
    const matches = (node.matchingProperties || []).filter((match): match is MatchingProperty => Boolean(match && match.name));
    const replaceable = matches.filter(match => match.replaceable);
    const readOnly = matches.filter(match => !match.replaceable);

    return (
        <span className={styles.matches}>
            {replaceable.length === 0 && (
                <Chip label={t('label.nothingToReplace')} color="warning"/>
            )}
            {replaceable.map((match, index) => (
                // eslint-disable-next-line react/no-array-index-key
                <span key={`r-${match.label}-${index}`} className={styles.match}>
                    <Typography variant="caption" weight="bold" component="span">{match.label || match.name}</Typography>
                    <MatchValue value={match.value} searchTerm={searchTerm} keyPrefix={`${node.uuid}-r${index}`}/>
                </span>
            ))}
            {readOnly.length > 0 && (
                <span className={`${styles.matches} ${styles.readOnly}`} role="group" aria-label={t('label.notReplacedHeading', {count: readOnly.length})}>
                    <Typography isUpperCase variant="caption" weight="bold" component="span">
                        {t('label.notReplacedHeading', {count: readOnly.length})}
                    </Typography>
                    {readOnly.map((match, index) => (
                        // eslint-disable-next-line react/no-array-index-key
                        <span key={`o-${match.label}-${index}`} className={styles.match}>
                            <Typography variant="caption" weight="bold" component="span">{match.label || match.name}</Typography>
                            <Typography isItalic variant="caption" component="span">{t(reasonKey(match))}</Typography>
                            <MatchValue value={match.value} searchTerm={searchTerm} keyPrefix={`${node.uuid}-o${index}`}/>
                        </span>
                    ))}
                </span>
            )}
        </span>
    );
};

/**
 * Results of a search, in a Moonstone DataTable as jContent's tables: selection, sortable columns, and
 * the Moonstone Pagination under the table. The table sorts and pages on the client.
 */
interface ResultsTableProps {
    readonly nodes: SearchNode[];
    readonly searchTerm: string;
    readonly selectedLanguage?: string;
    readonly siteKey?: string;
    readonly selectedNodes: string[];
    readonly onSelectionChange: (selection: string[]) => void;
}

export const ResultsTable = ({nodes, searchTerm, selectedLanguage, siteKey, selectedNodes, onSelectionChange}: ResultsTableProps) => {
    const {t} = useTranslation('search-and-replace');
    const [sortBy, setSortBy] = useState<ResultSortKey>('displayName');
    const [sortDirection, setSortDirection] = useState<SortDirection>('ascending');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(DEFAULT_ITEMS_PER_PAGE);
    const collator = useMemo(() => new Intl.Collator(selectedLanguage?.replace('_', '-'), {numeric: true, sensitivity: 'base'}), [selectedLanguage]);
    const rows = useMemo(() => nodes.filter(node => node && node.uuid), [nodes]);
    const sortedRows = useMemo(() => sortResults(rows, sortBy, sortDirection, collator), [rows, sortBy, sortDirection, collator]);
    // A page past the end, once the rows shrank, shows the last page
    const page = Math.min(currentPage, Math.max(1, Math.ceil(sortedRows.length / itemsPerPage)));
    const pageRows = useMemo(() => sortedRows.slice((page - 1) * itemsPerPage, page * itemsPerPage), [sortedRows, page, itemsPerPage]);
    const replaceableIds = useMemo(() => new Set(rows.filter(isReplaceableNode).map(node => node.uuid)), [rows]);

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

    // DataTable cannot disable one checkbox: a row with nothing to replace is greyed out and dropped here
    const handleSelectionChange = useCallback(
        (selection: string[]) => onSelectionChange(selection.filter(id => replaceableIds.has(id))),
        [onSelectionChange, replaceableIds]
    );
    const formatDate = useCallback((value: string | null | undefined) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm') : ''), []);

    const columns = useMemo((): Array<DataTableColumn<SearchNode>> => [
        {
            key: 'displayName',
            label: t('label.name'),
            width: width(0.22),
            isSortable: true,
            render: ({data}) => (
                <Typography isNowrap variant="body" weight="bold" title={data.displayName || data.name}>
                    {data.displayName || data.name}
                </Typography>
            )
        },
        {
            key: 'nodeTypeLabel',
            label: t('label.contentType'),
            width: width(0.13),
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
            width: width(0.24),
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
            width: width(0.11),
            isSortable: true,
            render: ({data}) => <Typography variant="caption">{formatDate(data.lastModified)}</Typography>
        },
        {
            key: 'matchingProperties',
            label: t('label.matches'),
            width: width(0.30),
            isSortable: true,
            isScrollable: true,
            render: ({data}) => <MatchesCell node={data} searchTerm={searchTerm}/>
        }
    ], [t, siteKey, selectedLanguage, searchTerm, formatDate]);

    // The Moonstone Pagination under the table, apart from it, as in jContent and browse-content-types
    return (
        <>
            <DataTable
                enableSelection
                enableSorting
                enablePagination={false}
                className={styles.resultsTable}
                aria-label={t('label.resultsTable')}
                primaryKey="uuid"
                data={pageRows}
                columns={columns}
                selection={selectedNodes}
                sortBy={sortBy}
                sortDirection={sortDirection}
                rowProps={({data}) => (replaceableIds.has(data.uuid) ?
                    {} :
                    {'data-snr-replaceable': 'false', title: t('label.nothingToReplaceRow')})}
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
