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
import type {ResultRow, SearchFiltersValue, SearchNode, SearchNodesData, SearchOptions, SiteLanguagesData, SiteNodeTypesData, WordMatch} from './SearchAndReplace.types.ts';
import {isReplaceableRow, toResultRows} from './utils/rows.utils.ts';
import {sameFilters} from './utils/filters.utils.ts';
import {Button as ButtonWithRef} from '../vendor/moonstone/Button.tsx';
import {FilterBar, useClickThroughSelectorOverlay} from './components/FilterBar.tsx';
import type {NodeTypeOption} from './components/FilterBar.tsx';
import {ResultsTable} from './components/ResultsTable.tsx';
import {ColumnChooser} from './components/ColumnChooser.tsx';
import {useShownColumns} from './utils/columns.utils.ts';
import {ReplaceModal} from './components/ReplaceModal.tsx';
import {ResultSidePanel, useResultSidePanel} from './components/ResultSidePanel.tsx';
import styles from './SearchAndReplace.module.scss';

const SEARCH_RESULT_LIMIT = 200;
const DEFAULT_OPTIONS: SearchOptions = {matchCase: false, wordMatch: 'WHOLE_WORD'};
const WORD_MATCHES: WordMatch[] = ['WHOLE_WORD', 'PART_OF_WORD'];

interface SearchAndReplaceProps {
    readonly siteKey: string;
    readonly editedLanguage?: string;
}

// eslint-disable-next-line complexity
export const SearchAndReplace = ({siteKey, editedLanguage}: SearchAndReplaceProps) => {
    const {t, i18n} = useTranslation('search-and-replace');
    const uiLanguage = i18n?.language || 'en';
    const sidePanel = useResultSidePanel();

    const [searchTerm, setSearchTerm] = useState('');
    const [currentSearchTerm, setCurrentSearchTerm] = useState('');
    const [filters, setFilters] = useState<SearchFiltersValue>({});
    const [appliedFilters, setAppliedFilters] = useState<SearchFiltersValue>({});
    const [selectedRows, setSelectedRows] = useState<string[]>([]);
    const [replaceModalOpen, setReplaceModalOpen] = useState(false);
    const {shownColumns, toggleColumn} = useShownColumns();
    const [selectedLanguage, setSelectedLanguage] = useState(editedLanguage || uiLanguage.split('-')[0]);
    const [appliedLanguage, setAppliedLanguage] = useState(selectedLanguage);
    const [searchOptions, setSearchOptions] = useState<SearchOptions>(DEFAULT_OPTIONS);
    const [appliedOptions, setAppliedOptions] = useState<SearchOptions>(DEFAULT_OPTIONS);
    const [previewedRow, setPreviewedRow] = useState<ResultRow | null>(null);
    const {openSidePanel} = sidePanel;
    const handleOpenSidePanel = useMemo(() => openSidePanel && ((row: ResultRow) => {
        setPreviewedRow(row);
        openSidePanel(row.uuid);
    }), [openSidePanel]);
    const previewedRowId = previewedRow && previewedRow.uuid === sidePanel.previewedUuid ? previewedRow.id : undefined;
    const sidePanelFailedRow = previewedRow && previewedRow.uuid === sidePanel.failedUuid ? previewedRow : null;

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
    const wordMatchDropdownData = useMemo(() => WORD_MATCHES.map(wordMatch => ({
        label: t(`label.wordMatch.${wordMatch}`),
        value: wordMatch
    })), [t]);
    const languageDropdownData = useMemo(() => {
        return languageOptions.map(language => ({
            label: getLanguageLabel(language),
            value: language
        }));
    }, [languageOptions, getLanguageLabel]);

    useEffect(() => {
        if (editedLanguage) {
            // oxlint-disable-next-line react/set-state-in-effect -- existing finding, kept when the module moved to oxlint
            setSelectedLanguage(editedLanguage);
        }
    }, [editedLanguage]);

    useEffect(() => {
        if (siteLanguages.length === 0) {
            return;
        }

        if (!siteLanguages.includes(selectedLanguage)) {
            // oxlint-disable-next-line react/set-state-in-effect -- existing finding, kept when the module moved to oxlint
            setSelectedLanguage(siteLanguages[0]);
        }
    }, [siteLanguages, selectedLanguage]);

    const {data, loading, error, refetch} = useQuery<SearchNodesData>(SEARCH_NODES_QUERY, {
        variables: {
            termToSearch: currentSearchTerm,
            siteKey,
            language: appliedLanguage,
            filters: Object.keys(appliedFilters).length > 0 ? appliedFilters : null,
            limit: SEARCH_RESULT_LIMIT,
            ...appliedOptions
        },
        skip: !currentSearchTerm || currentSearchTerm.trim() === '',
        fetchPolicy: 'network-only'
    });

    const handleSearch = useCallback(() => {
        if (searchTerm.trim()) {
            setCurrentSearchTerm(searchTerm);
            setAppliedLanguage(selectedLanguage);
            setAppliedFilters(filters);
            setAppliedOptions(searchOptions);
            setSelectedRows([]);
        }
    }, [searchTerm, selectedLanguage, filters, searchOptions]);

    const handleKeyPress = useCallback((event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') {
            handleSearch();
        }
    }, [handleSearch]);

    const handleClearFilters = useCallback(() => {
        setFilters({});
        setAppliedFilters({});
        setSelectedRows([]);
    }, []);

    const handleClear = useCallback(() => {
        setSearchTerm('');
        setCurrentSearchTerm('');
        setSelectedRows([]);
    }, []);

    const handleReplace = useCallback(() => {
        if (selectedRows.length > 0) {
            setReplaceModalOpen(true);
        }
    }, [selectedRows]);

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
    const optionsChanged = (Object.keys(DEFAULT_OPTIONS) as Array<keyof SearchOptions>).some(option => searchOptions[option] !== appliedOptions[option]);
    const searchChanged = selectedLanguage !== appliedLanguage || optionsChanged || !sameFilters(filters, appliedFilters);
    const searchPending = canSearch && Boolean(currentSearchTerm) && searchChanged;
    const searchButtonRef = useRef<HTMLButtonElement>(null);
    useClickThroughSelectorOverlay(searchButtonRef);

    const {data: nodeTypesData, error: nodeTypesError} = useQuery<SiteNodeTypesData>(GET_SITE_NODE_TYPES_QUERY, {
        variables: {siteKey, language: uiLanguage.split('-')[0]},
        skip: !siteKey,
        fetchPolicy: 'cache-first',
        onError: queryError => console.error('Search and Replace: cannot load the content types of the site', queryError)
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
        const headingKey = resultRows.length === 1 ? 'one' : 'many';
        resultsHeading = t(`label.resultsHeading.${appliedOptions.wordMatch}.${headingKey}`,
            {count: resultRows.length, term: currentSearchTerm, interpolation: {escapeValue: false}});
    }

    const cardClassName = sidePanel.isFullScreen ? `${styles.card} ${styles.hidden}` : styles.card;

    return (
        <div className={styles.root}>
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
                                    }
                                }}
                            />
                            <SearchInput
                                // oxlint-disable-next-line jsx-a11y/no-autofocus -- existing finding, kept when the module moved to oxlint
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
                                checked={searchOptions.matchCase}
                                onChange={(_event: unknown, _value: unknown, checked: boolean) => setSearchOptions(current => ({...current, matchCase: checked}))}
                            />
                            <Dropdown
                                className={styles.wordMatchDropdown}
                                aria-label={t('label.wordMatchLabel')}
                                data-snr-role="word-match"
                                data={wordMatchDropdownData}
                                value={searchOptions.wordMatch}
                                size="medium"
                                variant="outlined"
                                onChange={(event, item) => {
                                    if (item?.value) {
                                        setSearchOptions(current => ({...current, wordMatch: item.value as WordMatch}));
                                    }
                                }}
                            />
                        </div>
                        <div className={styles.filterLine}>
                            <div className={styles.filters}>
                                <FilterBar
                                    filters={filters}
                                    nodeTypes={nodeTypeOptions}
                                    hasNodeTypesError={Boolean(nodeTypesError)}
                                    siteKey={siteKey}
                                    language={selectedLanguage}
                                    locale={uiLanguage}
                                    onChange={setFilters}
                                />
                            </div>
                            <div className={styles.searchActions}>
                                {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- existing finding, kept when the module moved to oxlint */}
                                <div role="status">
                                    {searchPending && (
                                        <Typography variant="caption" data-snr-role="search-pending">{t('label.applyOnSearch')}</Typography>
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
                                    <div className={styles.resultsHeader} data-snr-role="results-header">
                                        <div className={styles.resultsTitle}>
                                            <Typography component="h2" variant="heading" id="snr-results-heading" className={styles.resultsHeading}>
                                                {resultsHeading}
                                            </Typography>
                                            {selectedRows.length > 0 && (
                                                <>
                                                    {/* A space, not a margin: a line that starts with the badge drops it */}
                                                    <span className={styles.badgeSpace}>{' '}</span>
                                                    <Chip label={selectedLabel} color="accent" className={styles.selectedCount} data-snr-role="selected-count"/>
                                                </>
                                            )}
                                        </div>
                                        {!loading && !error && hasResults && (
                                            <div className={styles.resultsActions}>
                                                <ColumnChooser shownColumns={shownColumns} onToggle={toggleColumn}/>
                                                <Button
                                                    label={t('label.replaceWith')}
                                                    color="accent"
                                                    size="big"
                                                    isDisabled={selectedRows.length === 0}
                                                    data-snr-role="replace"
                                                    onClick={handleReplace}
                                                />
                                            </div>
                                        )}
                                    </div>
                                    {searchResults?.truncated && (
                                        <Chip label={t('label.resultsTruncated')} color="warning" className={styles.truncated} data-snr-role="results-truncated"/>
                                    )}
                                    {sidePanelFailedRow && (
                                        <Typography variant="body" color="danger" role="alert" data-snr-role="side-panel-error">
                                            {t('label.sidePanelError', {name: sidePanelFailedRow.displayName || sidePanelFailedRow.name, interpolation: {escapeValue: false}})}
                                        </Typography>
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
                                        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- existing finding, kept when the module moved to oxlint
                                        <div className={styles.state} role="status">
                                            <Typography variant="subheading">{t('label.noResultsTitle')}</Typography>
                                            <Typography variant="body">
                                                {t(`label.noResultsDescription.${appliedOptions.wordMatch}`, {term: currentSearchTerm, interpolation: {escapeValue: false}})}
                                            </Typography>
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
                                            shownColumns={shownColumns}
                                            selectedLanguage={appliedLanguage}
                                            siteKey={siteKey}
                                            searchTerm={currentSearchTerm}
                                            options={appliedOptions}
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
                            selectedLanguage={appliedLanguage}
                            siteKey={siteKey}
                            selectedRows={resultRows.filter(isReplaceableRow).filter(row => selectedRows.includes(row.id))}
                            searchTerm={currentSearchTerm}
                            options={appliedOptions}
                            isSiteMultilingual={siteLanguages.length > 1}
                            onClose={() => setReplaceModalOpen(false)}
                            onReplaceComplete={handleReplaceComplete}
                        />
                    )}
                </div>
            </LayoutContent>
        </div>
    );
};
