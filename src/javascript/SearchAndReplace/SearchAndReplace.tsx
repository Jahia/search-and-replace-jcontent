import {useState, useCallback, useMemo, useEffect, useRef} from 'react';
import type {ChangeEvent, KeyboardEvent} from 'react';
import {useTranslation} from 'react-i18next';
import {useQuery} from '@apollo/client';
import {
    Header,
    LayoutContent,
    Typography,
    SearchInput,
    Dropdown,
    Button,
    Chip,
    CheckboxItem,
    Loader
} from '@jahia/moonstone';
import {GET_SITE_LANGUAGES_QUERY, GET_SITE_NODE_TYPES_QUERY, SEARCH_NODES_QUERY} from './SearchAndReplace.gql-queries.ts';
import type {ResultRow, SearchFiltersValue, SearchNode, SearchNodesData, SiteLanguagesData, SiteNodeTypesData} from './SearchAndReplace.types.ts';
import {toResultRows} from './utils/rows.utils.ts';
import {sameFilters} from './utils/filters.utils.ts';
import {Button as ButtonWithRef} from '../vendor/moonstone/Button.tsx';
import {FilterBar, useClickThroughSelectorOverlay} from './components/FilterBar.tsx';
import type {NodeTypeOption} from './components/FilterBar.tsx';
import {ResultsTable} from './components/ResultsTable.tsx';
import {ReplaceModal} from './components/ReplaceModal.tsx';
import {ResultSidePanel, useResultSidePanel} from './components/ResultSidePanel.tsx';
import type {ResultSidePanelState} from './components/ResultSidePanel.tsx';
import styles from './SearchAndReplace.module.scss';

// Items asked from the server per search, each with its matching properties: the table shows one row
// per property, so it can hold more rows. The server caps the items of a replacement at the same size.
const SEARCH_RESULT_LIMIT = 200;

interface SearchAndReplaceProps {
    readonly siteKey: string;
    /** The language jContent edits; the search starts on it and follows it */
    readonly editedLanguage?: string;
}

interface SearchAndReplaceScreenProps extends SearchAndReplaceProps {
    readonly sidePanel: ResultSidePanelState;
}

/**
 * The screen: search, results, replace.
 */
// eslint-disable-next-line complexity
const SearchAndReplaceScreen = ({siteKey, editedLanguage, sidePanel}: SearchAndReplaceScreenProps) => {
    const {t, i18n} = useTranslation('search-and-replace');
    const uiLanguage = i18n?.language || 'en';

    // State management
    const [searchTerm, setSearchTerm] = useState('');
    const [currentSearchTerm, setCurrentSearchTerm] = useState('');
    // The filters of the bar prepare the next search; the results shown keep the filters of their search
    const [filters, setFilters] = useState<SearchFiltersValue>({});
    const [appliedFilters, setAppliedFilters] = useState<SearchFiltersValue>({});
    const [selectedRows, setSelectedRows] = useState<string[]>([]);
    const [replaceModalOpen, setReplaceModalOpen] = useState(false);
    const [selectedLanguage, setSelectedLanguage] = useState(editedLanguage || uiLanguage.split('-')[0]);
    const [deepSearch, setDeepSearch] = useState(false);
    const [matchCase, setMatchCase] = useState(false);
    // The row whose eye or menu opened the side panel; the item's other rows stay as they are
    const [previewedRow, setPreviewedRow] = useState<ResultRow | null>(null);
    const {openSidePanel} = sidePanel;
    const handleOpenSidePanel = useMemo(() => openSidePanel && ((row: ResultRow) => {
        setPreviewedRow(row);
        openSidePanel(row.uuid);
    }), [openSidePanel]);
    const previewedRowId = previewedRow && previewedRow.uuid === sidePanel.previewedUuid ? previewedRow.id : undefined;

    const {data: siteLanguagesData} = useQuery<SiteLanguagesData>(GET_SITE_LANGUAGES_QUERY, {
        variables: {
            workspace: 'EDIT',
            scope: `/sites/${siteKey}`
        },
        skip: !siteKey,
        fetchPolicy: 'cache-first'
    });

    const siteLanguages = useMemo(() => {
        return siteLanguagesData?.jcr?.nodeByPath?.languages?.values || [];
    }, [siteLanguagesData]);
    const languageOptions = useMemo(() => (siteLanguages.length > 0 ? siteLanguages : [selectedLanguage]), [siteLanguages, selectedLanguage]);
    const languageDisplayNames = useMemo(() => {
        if (typeof Intl === 'undefined' || typeof Intl.DisplayNames !== 'function') {
            return null;
        }

        try {
            return new Intl.DisplayNames([uiLanguage], {type: 'language'});
        } catch {
            return null;
        }
    }, [uiLanguage]);
    const getLanguageLabel = useCallback((language: string) => {
        if (!language) {
            return '';
        }

        const normalizedLanguage = language.replace('_', '-');
        const lowerCaseCode = normalizedLanguage.toLowerCase();
        let displayName = normalizedLanguage;

        if (languageDisplayNames) {
            displayName = languageDisplayNames.of(normalizedLanguage) ||
                languageDisplayNames.of(normalizedLanguage.split('-')[0]) ||
                normalizedLanguage;
        }

        return `${displayName} (${lowerCaseCode})`;
    }, [languageDisplayNames]);
    const languageDropdownData = useMemo(() => {
        return languageOptions.map(language => ({
            label: getLanguageLabel(language),
            value: language
        }));
    }, [languageOptions, getLanguageLabel]);

    // The switcher wins each time it changes; in between, the editor may pick another language
    useEffect(() => {
        if (editedLanguage) {
            setSelectedLanguage(editedLanguage);
            setSelectedRows([]);
        }
    }, [editedLanguage]);

    useEffect(() => {
        if (siteLanguages.length === 0) {
            return;
        }

        if (!siteLanguages.includes(selectedLanguage)) {
            setSelectedLanguage(siteLanguages[0]);
        }
    }, [siteLanguages, selectedLanguage]);

    // GraphQL query for search
    const {data, loading, error, refetch} = useQuery<SearchNodesData>(SEARCH_NODES_QUERY, {
        variables: {
            termToSearch: currentSearchTerm,
            siteKey,
            language: selectedLanguage,
            filters: Object.keys(appliedFilters).length > 0 ? appliedFilters : null,
            limit: SEARCH_RESULT_LIMIT,
            deepSearch,
            matchCase
        },
        skip: !currentSearchTerm || currentSearchTerm.trim() === '',
        fetchPolicy: 'network-only'
    });

    // Search handler: the search takes the filters of the bar
    const handleSearch = useCallback(() => {
        if (searchTerm.trim()) {
            setCurrentSearchTerm(searchTerm);
            setAppliedFilters(filters);
            setSelectedRows([]);
        }
    }, [searchTerm, filters]);

    // Enter key handler
    const handleKeyPress = useCallback((event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') {
            handleSearch();
        }
    }, [handleSearch]);

    // The no-results state empties the bar and runs its search again with no filter
    const handleClearFilters = useCallback(() => {
        setFilters({});
        setAppliedFilters({});
        setSelectedRows([]);
    }, []);

    // The cross of the search field empties the term, the results and the selection; the filters stay in the bar
    const handleClear = useCallback(() => {
        setSearchTerm('');
        setCurrentSearchTerm('');
        setSelectedRows([]);
    }, []);

    // Replace handler
    const handleReplace = useCallback(() => {
        if (selectedRows.length > 0) {
            setReplaceModalOpen(true);
        }
    }, [selectedRows]);

    // Replace complete handler
    const handleReplaceComplete = useCallback(() => {
        setReplaceModalOpen(false);
        setSelectedRows([]);
        refetch();
    }, [refetch]);

    const searchResults = data?.searchAndReplace?.searchNodes || null;
    const resultNodes = useMemo(
        () => (Array.isArray(searchResults?.nodes) ? searchResults.nodes : []).filter((node): node is SearchNode => Boolean(node)),
        [searchResults]
    );
    const resultRows = useMemo(() => toResultRows(resultNodes), [resultNodes]);
    const hasResults = resultRows.length > 0;
    const appliedFilterCount = Object.keys(appliedFilters).length;
    const canSearch = Boolean(searchTerm.trim());
    // Said only while Search can apply the filters
    const filtersPending = canSearch && Boolean(currentSearchTerm) && !sameFilters(filters, appliedFilters);
    // With a filter selector open, one click on Search closes the selector and runs the search
    const searchButtonRef = useRef<HTMLButtonElement>(null);
    useClickThroughSelectorOverlay(searchButtonRef);

    // The content types of the filter: the editorial types of the site, and the types of the results, such as pages
    const {data: nodeTypesData} = useQuery<SiteNodeTypesData>(GET_SITE_NODE_TYPES_QUERY, {
        variables: {siteKey, language: uiLanguage.split('-')[0]},
        skip: !siteKey,
        fetchPolicy: 'cache-first'
    });
    const nodeTypeOptions = useMemo(() => {
        const options = new Map<string, string>();
        (nodeTypesData?.jcr?.nodeTypes?.nodes || []).forEach(nodeType => {
            if (nodeType?.name) {
                options.set(nodeType.name, nodeType.displayName || nodeType.name);
            }
        });
        resultNodes.forEach(node => {
            if (node.nodeType && !options.has(node.nodeType)) {
                options.set(node.nodeType, node.nodeTypeLabel || node.nodeType);
            }
        });
        // Two types with one label, such as two Carousel types, show their names
        const labels = Array.from(options.values());
        return Array.from(options, ([value, label]): NodeTypeOption => ({
            value,
            label: labels.indexOf(label) === labels.lastIndexOf(label) ? label : `${label} (${value})`
        })).sort((a, b) => a.label.localeCompare(b.label, uiLanguage));
    }, [nodeTypesData, resultNodes, uiLanguage]);

    // I18next in jContent ignores the _one suffix, so the singular has its own key
    const selectedLabel = selectedRows.length === 1 ? t('label.selectedOne') : t('label.selected', {count: selectedRows.length});

    let resultsHeading = t('label.resultsTable');
    if (hasResults) {
        resultsHeading = resultRows.length === 1 ? t('label.oneResult') : t('label.resultCount', {count: resultRows.length});
    }

    // Hidden, not removed, while the side panel takes the whole screen: the table keeps its sort and page
    const cardClassName = sidePanel.isFullScreen ? `${styles.card} ${styles.hidden}` : styles.card;

    return (
        <LayoutContent
            hasPadding
            className={styles.layout}
            data-snr-role="panel"
            header={<Header title={t('label.title', {siteInfo: siteKey})}/>}
        >
            <div className={styles.content}>
                <section className={cardClassName} aria-labelledby="snr-search-heading">
                    <Typography component="h2" variant="heading" id="snr-search-heading">
                        {t('label.heroTitle')}
                    </Typography>
                    <Typography variant="body">{t('label.heroDescription')}</Typography>
                    <div className={styles.searchBar} data-snr-role="search-row">
                        <Dropdown
                            className={styles.searchLanguageDropdown}
                            aria-label={t('label.language')}
                            data={languageDropdownData}
                            value={selectedLanguage}
                            size="medium"
                            variant="outlined"
                            onChange={(event, item) => {
                                if (item?.value) {
                                    setSelectedLanguage(item.value);
                                    setSelectedRows([]);
                                }
                            }}
                        />
                        <SearchInput
                            autoFocus
                            className={styles.searchInput}
                            aria-label={t('label.searchPlaceholder')}
                            placeholder={t('label.searchPlaceholder')}
                            value={searchTerm}
                            size="big"
                            onChange={(e: ChangeEvent<HTMLInputElement>) => setSearchTerm(e.target.value)}
                            onKeyPress={handleKeyPress}
                            onClear={handleClear}
                        />
                    </div>
                    <div className={styles.searchOptions}>
                        <CheckboxItem
                            id="search-and-replace-match-case"
                            className={styles.matchCase}
                            value="matchCase"
                            label={t('label.matchCase')}
                            checked={matchCase}
                            onChange={(_event: unknown, _value: unknown, checked: boolean) => {
                                setMatchCase(checked);
                                setSelectedRows([]);
                            }}
                        />
                        <CheckboxItem
                            id="search-and-replace-deep-search"
                            className={styles.deepSearch}
                            value="deepSearch"
                            label={t('label.deepSearch')}
                            checked={deepSearch}
                            onChange={(_event: unknown, _value: unknown, checked: boolean) => {
                                setDeepSearch(checked);
                                setSelectedRows([]);
                            }}
                        />
                    </div>
                    {/* The last line of the card: the filters, always in view so an editor can set a path or a content
                        type before the first search, then the Search button at its right end; Enter in the field also searches */}
                    <div className={styles.filterLine}>
                        <div className={styles.filters}>
                            <FilterBar
                                filters={filters}
                                nodeTypes={nodeTypeOptions}
                                siteKey={siteKey}
                                language={selectedLanguage}
                                locale={uiLanguage}
                                onChange={setFilters}
                            />
                        </div>
                        <div className={styles.searchActions}>
                            <div role="status">
                                {filtersPending && (
                                    <Typography variant="caption" data-snr-role="filters-pending">{t('label.filterBar.applyOnSearch')}</Typography>
                                )}
                            </div>
                            <ButtonWithRef
                                ref={searchButtonRef}
                                className={styles.searchButton}
                                label={t('label.searchButton')}
                                color="accent"
                                size="big"
                                isDisabled={!canSearch}
                                data-snr-role="search"
                                onClick={handleSearch}
                            />
                        </div>
                    </div>
                </section>

                {(currentSearchTerm || sidePanel.node) && (
                    <div className={styles.resultsRow}>
                        {currentSearchTerm && (
                            <section className={cardClassName} aria-labelledby="snr-results-heading" aria-busy={loading}>
                                <div className={styles.resultsHeader}>
                                    <Typography component="h2" variant="heading" id="snr-results-heading">
                                        {resultsHeading}
                                    </Typography>
                                    <div className={styles.chips}>
                                        {searchResults?.truncated && (
                                            <Chip label={t('label.resultsTruncated')} color="warning"/>
                                        )}
                                        {selectedRows.length > 0 && (
                                            <Chip label={selectedLabel} color="accent" data-snr-role="selected-count"/>
                                        )}
                                    </div>
                                </div>
                                {!loading && !error && hasResults && (
                                    <div className={styles.tableToolbar}>
                                        <Button
                                            label={t('label.replaceWith')}
                                            color="accent"
                                            isDisabled={selectedRows.length === 0}
                                            data-snr-role="replace"
                                            onClick={handleReplace}
                                        />
                                    </div>
                                )}

                                {loading && (
                                    <div className={styles.state}>
                                        <Loader size="big"/>
                                        <Typography variant="subheading">{t('label.searching')}</Typography>
                                        <Typography variant="caption">{t('label.searchingDescription')}</Typography>
                                    </div>
                                )}

                                {error && (
                                    <div className={styles.state} role="alert">
                                        <Typography variant="subheading" color="danger">{t('label.errorTitle')}</Typography>
                                        <Typography variant="body" color="danger">{error.message}</Typography>
                                    </div>
                                )}

                                {!loading && !error && !hasResults && (
                                    <div className={styles.state} role="status">
                                        <Typography variant="subheading">{t('label.noResultsTitle')}</Typography>
                                        <Typography variant="body">{t('label.noResultsDescription', {term: currentSearchTerm})}</Typography>
                                        {appliedFilterCount > 0 && (
                                            <Button
                                                label={t('label.clearFilters')}
                                                variant="outlined"
                                                data-snr-role="clear-filters"
                                                onClick={handleClearFilters}
                                            />
                                        )}
                                    </div>
                                )}

                                {!loading && !error && hasResults && (
                                    <ResultsTable
                                        rows={resultRows}
                                        selectedLanguage={selectedLanguage}
                                        siteKey={siteKey}
                                        searchTerm={currentSearchTerm}
                                        matchCase={matchCase}
                                        selectedRows={selectedRows}
                                        previewedRowId={previewedRowId}
                                        onSelectionChange={setSelectedRows}
                                        onOpenSidePanel={handleOpenSidePanel}
                                    />
                                )}
                            </section>
                        )}
                        <div className={sidePanel.isFullScreen ? `${styles.sidePanel} ${styles.sidePanelFullScreen}` : styles.sidePanel}>
                            <ResultSidePanel node={sidePanel.node}/>
                        </div>
                    </div>
                )}

                {replaceModalOpen && (
                    <ReplaceModal
                        isOpen={replaceModalOpen}
                        selectedLanguage={selectedLanguage}
                        siteKey={siteKey}
                        selectedRows={resultRows.filter(row => selectedRows.includes(row.id))}
                        searchTerm={currentSearchTerm}
                        matchCase={matchCase}
                        onClose={() => setReplaceModalOpen(false)}
                        onReplaceComplete={handleReplaceComplete}
                    />
                )}
            </div>
        </LayoutContent>
    );
};

/**
 * Search and Replace: find a term in a site and replace it in the properties the editor selects.
 * jContent's side panel opens below the search card, at the right of the results.
 */
export const SearchAndReplace = (props: SearchAndReplaceProps) => {
    const sidePanel = useResultSidePanel();

    return (
        <div className={styles.root}>
            <SearchAndReplaceScreen {...props} sidePanel={sidePanel}/>
        </div>
    );
};

export default SearchAndReplace;
