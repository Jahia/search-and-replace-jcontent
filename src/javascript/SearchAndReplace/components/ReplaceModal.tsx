import {useState, useCallback, useMemo} from 'react';
import type {ChangeEvent, KeyboardEvent} from 'react';
import {useTranslation} from 'react-i18next';
import type {TFunction} from 'i18next';
import {useLazyQuery, useMutation} from '@apollo/client';
import {
    Banner,
    Button,
    Chip,
    Dropdown,
    EmptyData,
    Input,
    Language,
    Loader,
    Modal,
    ModalBody,
    ModalFooter,
    ModalHeader,
    Pagination,
    Typography
} from '@jahia/moonstone';
import {PREVIEW_REPLACE_QUERY, PREVIEW_REPLACE_SUMMARY_QUERY, REPLACE_IN_NODES_MUTATION} from '../SearchAndReplace.gql-queries.ts';
import type {
    NodePreview,
    PropertyPreview,
    ReplaceResult,
    ReplaceSummary,
    ReplaceableRow,
    ReplacementCase,
    SearchOptions,
    TextRange
} from '../SearchAndReplace.types.ts';
import {nodePreviewsOf, replaceResultOf, replaceSummaryOf} from '../SearchAndReplace.gql-results.ts';
import type {PreviewReplaceData, PreviewReplaceSummaryData, ReplaceInNodesData} from '../SearchAndReplace.gql-results.ts';
import {groupByItem, toPropertyRefs} from '../utils/rows.utils.ts';
import {failureMessage} from '../utils/failures.utils.ts';
import {PreviewItem} from './PreviewItem.tsx';
import styles from './ReplaceModal.module.scss';
import DOMPurify from 'dompurify';
import {
    PREVIEW_HTML_CONFIG,
    isHtmlContent,
    renderHighlightedText,
    renderMarkedText,
    sanitizeAndHighlightHtml,
    sanitizeAndMarkHtml
} from '../utils/highlight.utils.tsx';

type Step = 'review' | 'progress' | 'complete';

const DEFAULT_PREVIEW_ITEMS_PER_PAGE = 20;
const PREVIEW_ITEMS_PER_PAGE_OPTIONS = [10, 20, 50];

// Once a preview is shown and Replace can run, the button names the items it changes, as the summary ends with them
const replaceLabelOf = (t: TFunction, canReplace: boolean, isSummaryShown: boolean, summary?: ReplaceSummary | null) => {
    if (!canReplace || !isSummaryShown || !summary) {
        return t('label.executeReplace');
    }

    return t(summary.items === 1 ? 'label.replaceInOneItem' : 'label.replaceInItems', {count: summary.items});
};

// A preview shows the replacement and the case it was written in: changing either makes it outdated, and the banner names which
const outdatedPreviewKey = (previewedTerm: string | null, previewedCase: ReplacementCase, replacementTerm: string, replacementCase: ReplacementCase) => {
    if (previewedTerm === null) {
        return null;
    }

    const isTermChanged = previewedTerm !== replacementTerm;
    const isCaseChanged = previewedCase !== replacementCase;
    if (isTermChanged) {
        return isCaseChanged ? 'label.previewOutdatedTermAndCase' : 'label.previewOutdated';
    }

    return isCaseChanged ? 'label.previewOutdatedCase' : null;
};

interface CaseChoice {
    readonly value: ReplacementCase;
    readonly isDisabled: boolean;
    readonly isKeepOriginalDisabled: boolean;
    readonly hintKey: string | null;
}

// Match case finds the term in its case only, so the replacement is written as typed and neither option applies. A
// replacement that only changes the case of the term is written as typed too: keeping the case of each hit would change nothing.
const caseChoiceOf = (matchCase: boolean, searchTerm: string, replacementTerm: string, chosen: ReplacementCase): CaseChoice => {
    if (matchCase) {
        return {value: 'AS_TYPED', isDisabled: true, isKeepOriginalDisabled: true, hintKey: 'label.replacementCaseMatchCase'};
    }

    if (replacementTerm.trim() !== '' && replacementTerm.toLowerCase() === searchTerm.trim().toLowerCase()) {
        return {value: 'AS_TYPED', isDisabled: false, isKeepOriginalDisabled: true, hintKey: 'label.replacementCaseCaseOnly'};
    }

    return {value: chosen, isDisabled: false, isKeepOriginalDisabled: false, hintKey: null};
};

const propertyLabel = (prop: PropertyPreview) => (prop.label && prop.label !== prop.name ? `${prop.label} (${prop.name})` : prop.name);

interface ReplaceModalProps {
    readonly onClose: () => void;
    readonly siteKey: string;
    readonly selectedLanguage: string;
    readonly selectedRows: ReplaceableRow[];
    readonly searchTerm: string;
    readonly options: SearchOptions;
    readonly isSiteMultilingual: boolean;
    readonly onReplaceComplete: () => void;
}

export const ReplaceModal = ({onClose, siteKey, selectedLanguage, selectedRows, searchTerm, options, isSiteMultilingual, onReplaceComplete}: ReplaceModalProps) => {
    const {t, i18n} = useTranslation('search-and-replace');
    const [replacementTerm, setReplacementTerm] = useState('');
    const [chosenCase, setChosenCase] = useState<ReplacementCase>('AS_TYPED');
    const [previewedTerm, setPreviewedTerm] = useState<string | null>(null);
    const [previewedCase, setPreviewedCase] = useState<ReplacementCase>('AS_TYPED');
    const [step, setStep] = useState<Step>('review');
    const [replaceResult, setReplaceResult] = useState<ReplaceResult | null>(null);
    const [previewPage, setPreviewPage] = useState(1);
    const [previewItemsPerPage, setPreviewItemsPerPage] = useState(DEFAULT_PREVIEW_ITEMS_PER_PAGE);

    // No cache for the preview and the summary: searchAndReplace has no id, so their answers would replace the search in the cache
    const [loadPreview, {data: previewResult, loading: previewLoading, error: previewError}] = useLazyQuery<PreviewReplaceData>(PREVIEW_REPLACE_QUERY, {
        fetchPolicy: 'no-cache'
    });
    const [loadSummary, {data: summaryResult, loading: summaryLoading, error: summaryError}] = useLazyQuery<PreviewReplaceSummaryData>(PREVIEW_REPLACE_SUMMARY_QUERY, {
        fetchPolicy: 'no-cache'
    });

    const [replaceInNodes] = useMutation<ReplaceInNodesData>(REPLACE_IN_NODES_MUTATION, {
        onCompleted: data => {
            setReplaceResult(replaceResultOf(data));
            setStep('complete');
        },
        onError: error => {
            console.error('Replace error:', error);
            setReplaceResult({
                successfulNodes: [],
                failedNodes: Array.from(new Set(selectedRows.map(row => row.uuid))),
                totalPropertiesUpdated: 0,
                errors: [{message: error.message}]
            });
            setStep('complete');
        }
    });

    const properties = useMemo(() => toPropertyRefs(selectedRows), [selectedRows]);
    const items = useMemo(() => groupByItem(properties), [properties]);
    const isOnePage = items.length <= previewItemsPerPage;
    const previews = useMemo(() => nodePreviewsOf(previewResult), [previewResult]);
    const hasChanges = previews.some(preview => (preview.propertyPreviews || []).length > 0);
    const hasFailures = previews.some(preview => preview.error);
    const isPreviewShown = previewedTerm !== null;
    const shownTerm = previewedTerm ?? '';
    const caseChoice = caseChoiceOf(options.matchCase, searchTerm, replacementTerm, chosenCase);
    const outdatedKey = outdatedPreviewKey(previewedTerm, previewedCase, replacementTerm, caseChoice.value);
    const isPreviewOutdated = outdatedKey !== null;
    const canPreview = replacementTerm.trim() !== '' && properties.length > 0;
    const canReplace = isPreviewShown && !isPreviewOutdated && !previewLoading && !previewError && !summaryError && (hasChanges || !isOnePage);

    const baseVariables = useMemo(() => ({
        siteKey,
        properties,
        termToReplace: searchTerm,
        language: selectedLanguage,
        searchMode: options.matchCase ? 'EXACT_MATCH' : 'CASE_INSENSITIVE',
        wordMatch: options.wordMatch
    }), [siteKey, properties, searchTerm, selectedLanguage, options]);

    const handleExecuteReplace = useCallback(() => {
        if (!canReplace) {
            return;
        }

        setStep('progress');
        replaceInNodes({variables: {...baseVariables, replacementTerm: shownTerm, replacementCase: previewedCase}});
    }, [canReplace, shownTerm, previewedCase, baseVariables, replaceInNodes]);

    const loadPreviewPage = useCallback((term: string, termCase: ReplacementCase, page: number, itemsPerPage: number) => {
        setPreviewedTerm(term);
        setPreviewedCase(termCase);
        setPreviewPage(page);
        setPreviewItemsPerPage(itemsPerPage);
        loadPreview({variables: {
            ...baseVariables,
            replacementTerm: term,
            replacementCase: termCase,
            properties: items.slice((page - 1) * itemsPerPage, page * itemsPerPage).flat()
        }});
    }, [loadPreview, baseVariables, items]);

    // oxlint-disable react/preserve-manual-memoization -- existing finding, kept when the module moved to oxlint
    const handlePreview = useCallback(() => {
        if (canPreview) {
            loadPreviewPage(replacementTerm, caseChoice.value, 1, previewItemsPerPage);
            loadSummary({variables: {...baseVariables, replacementTerm, replacementCase: caseChoice.value}});
        }
    }, [canPreview, loadPreviewPage, loadSummary, baseVariables, replacementTerm, caseChoice.value, previewItemsPerPage]);
    // oxlint-enable react/preserve-manual-memoization

    const handleReplacementKeyDown = useCallback((event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            handlePreview();
        }
    }, [handlePreview]);

    const rowOf = (preview: NodePreview) => selectedRows.find(item => item.uuid === preview.nodeUuid);
    const failureOf = (preview: NodePreview) => failureMessage(t, i18n.language, preview.failure || {message: preview.error || ''});

    // One key per form, as the other counts of the screen: the i18next of jContent takes no plural suffix
    const countOf = (count: number, oneKey: string, manyKey: string) => t(count === 1 ? oneKey : manyKey, {count});
    const occurrencesOf = (count: number) => countOf(count, 'label.countOneOccurrence', 'label.countOccurrences');
    const propertiesOf = (count: number) => countOf(count, 'label.countOneProperty', 'label.countProperties');

    const itemSummary = (preview: NodePreview) => {
        if (preview.error) {
            return t('label.previewItemError');
        }

        const propertyPreviews = preview.propertyPreviews || [];
        return t('label.previewItemCounts', {
            occurrences: occurrencesOf(propertyPreviews.reduce((sum, prop) => sum + prop.occurrences, 0)),
            properties: propertiesOf(propertyPreviews.length)
        });
    };

    const isShared = (prop: PropertyPreview) => isSiteMultilingual && Boolean(prop.sharedByAllLanguages);
    const sharedChip = (hintKey: string, role: string) => (
        <Chip color="warning" icon={<Language/>} label={t('label.sharedByAllLanguages')} title={t(hintKey)} data-snr-role={role}/>
    );

    const summary = replaceSummaryOf(summaryResult);
    const isSummaryShown = isPreviewShown && !summaryLoading && !summaryError && Boolean(summary?.occurrences);
    const replaceLabel = replaceLabelOf(t, canReplace, isSummaryShown, summary);

    // The current value highlights each hit of the term; the new value, given what the replacement writes, highlights that only
    const renderPreviewValue = (value: string | null | undefined, valueClassName: string, written?: readonly TextRange[]) => {
        if (isHtmlContent(value)) {
            const html = written ? sanitizeAndMarkHtml(value, written, styles.highlight) : sanitizeAndHighlightHtml(value, searchTerm, styles.highlight, options);
            // Rich text from the repository, sanitized with an allowlist before it is rendered:
            // nosemgrep: jahia-react-dangerouslysetinnerhtml-unsanitized - value passes DOMPurify.sanitize with PREVIEW_HTML_CONFIG (formatting tags only, no attribute but class)
            return (
                <div
                    /* eslint-disable-next-line react/no-danger */
                    dangerouslySetInnerHTML={{__html: DOMPurify.sanitize(html, PREVIEW_HTML_CONFIG)}}
                    className={`${valueClassName} ${styles.modalPreviewHtml}`}
                />
            );
        }

        return (
            <Typography variant="body" className={valueClassName}>
                {written ? renderMarkedText(value, written, styles.highlight) : renderHighlightedText(value, searchTerm, styles.highlight, options)}
            </Typography>
        );
    };

    const renderFailedItems = () => {
        const failedItems = summary?.failedItems || 0;
        if (!isPreviewShown || summaryLoading || summaryError || failedItems === 0) {
            return null;
        }

        return (
            <Typography variant="body" color="danger" className={isPreviewOutdated ? styles.modalPreviewOutdated : undefined} data-snr-role="preview-summary-failed">
                {countOf(failedItems, 'label.previewSummaryOneFailed', 'label.previewSummaryFailed')}
            </Typography>
        );
    };

    const renderPreviewList = () => (
        <div className={isPreviewOutdated ? `${styles.modalPreviewSection} ${styles.modalPreviewOutdated}` : styles.modalPreviewSection} data-snr-role="preview-list">
            {previewLoading && <Loader/>}
            {previewError && (
                <Typography variant="body" color="danger">{previewError.message}</Typography>
            )}
            {!previewLoading && !previewError && !hasChanges && !hasFailures && (
                <Typography variant="body">{t(isOnePage ? 'label.previewNothing' : 'label.previewNothingOnPage')}</Typography>
            )}
            {!previewLoading && previews
                .filter(preview => preview.error || (preview.propertyPreviews || []).length > 0)
                .map(preview => {
                    const row = rowOf(preview);
                    return (
                        <PreviewItem
                            key={preview.nodeUuid}
                            id={`snr-preview-${preview.nodeUuid}`}
                            name={row?.displayName || row?.name || preview.nodePath || preview.nodeUuid}
                            typeLabel={row?.nodeTypeLabel}
                            nodeType={row?.nodeType}
                            path={row?.path || preview.nodePath}
                            summary={itemSummary(preview)}
                            marks={(preview.propertyPreviews || []).some(isShared) && sharedChip('label.sharedItemHint', 'shared-item')}
                            isDefaultExpanded={Boolean(preview.error)}
                        >
                            {preview.error && (
                                <Typography variant="caption" color="danger" data-snr-role="preview-failure">{failureOf(preview)}</Typography>
                            )}
                            {(preview.propertyPreviews || []).map(prop => (
                                <div key={`${preview.nodeUuid}-${prop.name}`} className={styles.modalPreviewProperty} data-snr-role="preview-property">
                                    <div className={styles.modalPreviewPropertyHeader}>
                                        <Typography variant="body" weight="bold">
                                            {propertyLabel(prop)}
                                        </Typography>
                                        {isShared(prop) && sharedChip('label.sharedFieldHint', 'shared-field')}
                                    </div>
                                    <div className={styles.modalPreviewValues}>
                                        {renderPreviewValue(prop.currentValue, styles.modalOldValue)}
                                        {renderPreviewValue(prop.newValue, styles.modalNewValue, prop.written || [])}
                                    </div>
                                </div>
                            ))}
                        </PreviewItem>
                    );
                })}
        </div>
    );

    const renderReview = () => (
        <>
            <ModalBody className={styles.modalReviewBody}>
                <section className={`${styles.card} ${styles.termsCard}`} aria-labelledby="snr-replace-terms-heading" data-snr-role="replace-terms">
                    <Typography component="h3" variant="subheading" weight="bold" id="snr-replace-terms-heading">
                        {selectedRows.length === 1 ? t('label.replaceInOneProperty') : t('label.replaceInProperties', {count: selectedRows.length})}
                    </Typography>
                    <div className={styles.termsRow}>
                        <div className={styles.termField}>
                            <Typography component="label" htmlFor="snr-search-term" variant="caption" weight="bold">
                                {t('label.searchTerm')}
                            </Typography>
                            <Input isReadOnly id="snr-search-term" size="big" value={searchTerm}/>
                        </div>
                        <div className={styles.replacementField}>
                            <Typography component="label" htmlFor="snr-replacement-term" variant="caption" weight="bold" className={styles.replacementLabel}>
                                {t('label.replacementTerm')}
                            </Typography>
                            <Input
                                // oxlint-disable-next-line jsx-a11y/no-autofocus -- existing finding, kept when the module moved to oxlint
                                autoFocus
                                id="snr-replacement-term"
                                size="big"
                                value={replacementTerm}
                                placeholder={t('label.enterReplacementTerm')}
                                onChange={(e: ChangeEvent<HTMLInputElement>) => setReplacementTerm(e.target.value)}
                                onKeyDown={handleReplacementKeyDown}
                            />
                            <Button
                                label={t('label.preview')}
                                size="big"
                                color="accent"
                                isDisabled={!canPreview}
                                data-snr-role="preview"
                                onClick={handlePreview}
                            />
                            <div className={styles.replacementCase}>
                                <Dropdown
                                    className={styles.replacementCaseDropdown}
                                    aria-label={t('label.replacementCase')}
                                    data-snr-role="replacement-case"
                                    data={[
                                        {label: t('label.replacementCaseKeepOriginal'), value: 'KEEP_ORIGINAL', isDisabled: caseChoice.isKeepOriginalDisabled},
                                        {label: t('label.replacementCaseAsTyped'), value: 'AS_TYPED'}
                                    ]}
                                    value={caseChoice.value}
                                    size="medium"
                                    variant="outlined"
                                    isDisabled={caseChoice.isDisabled}
                                    onChange={(_event, item) => {
                                        if (item?.value) {
                                            setChosenCase(item.value as ReplacementCase);
                                        }
                                    }}
                                />
                                {caseChoice.hintKey && (
                                    <Typography variant="caption" className={styles.replacementCaseHint} data-snr-role="replacement-case-hint">
                                        {t(caseChoice.hintKey)}
                                    </Typography>
                                )}
                            </div>
                        </div>
                    </div>
                </section>

                <section className={`${styles.card} ${styles.previewCard}`} aria-labelledby="snr-replace-preview-heading" aria-busy={previewLoading} data-snr-role="replace-preview">
                    <div className={styles.previewTitleRow}>
                        <Typography component="h3" variant="subheading" weight="bold" id="snr-replace-preview-heading">
                            {t('label.previewTitle')}
                        </Typography>
                        {isSummaryShown && summary && (
                            <Typography variant="body" weight="bold" className={isPreviewOutdated ? styles.modalPreviewOutdated : undefined} data-snr-role="preview-summary">
                                {t('label.previewSummary', {
                                    occurrences: occurrencesOf(summary.occurrences),
                                    properties: propertiesOf(summary.properties),
                                    items: countOf(summary.items, 'label.countOneItem', 'label.countItems')
                                })}
                            </Typography>
                        )}
                    </div>
                    {renderFailedItems()}
                    {isPreviewShown && summaryError && (
                        <Typography variant="body" color="danger" data-snr-role="preview-summary-error">
                            {t('label.previewSummaryError', {message: summaryError.message})}
                        </Typography>
                    )}
                    {!isPreviewShown && (
                        <EmptyData className={styles.previewEmpty} message={t('label.previewHint')}/>
                    )}
                    {outdatedKey && (
                        <Banner variant="warning" title={t('label.previewOutdatedTitle')} data-snr-role="preview-outdated">
                            {t(outdatedKey)}
                        </Banner>
                    )}
                    {isPreviewShown && renderPreviewList()}
                </section>
            </ModalBody>
            <ModalFooter className={styles.reviewFooter}>
                {isPreviewShown && (
                    <Pagination
                        className={styles.modalPagination}
                        currentPage={previewPage}
                        itemsPerPage={previewItemsPerPage}
                        itemsPerPageOptions={PREVIEW_ITEMS_PER_PAGE_OPTIONS}
                        totalOfItems={items.length}
                        i18n={{itemsPerPage: t('label.previewItemsPerPage'), of: t('label.of')}}
                        onPageChange={page => loadPreviewPage(shownTerm, previewedCase, page, previewItemsPerPage)}
                        onItemsPerPageChange={size => loadPreviewPage(shownTerm, previewedCase, 1, size)}
                    />
                )}
                <Button
                    label={t('label.cancel')}
                    size="big"
                    variant="outlined"
                    data-snr-role="cancel-replace"
                    onClick={onClose}
                />
                <Button
                    label={replaceLabel}
                    size="big"
                    color="accent"
                    isDisabled={!canReplace}
                    data-snr-role="run-replace"
                    onClick={handleExecuteReplace}
                />
            </ModalFooter>
        </>
    );

    const renderComplete = () => {
        const failedNodes = replaceResult?.failedNodes || [];
        const successfulNodes = replaceResult?.successfulNodes || [];
        const unchangedNodes = replaceResult?.unchangedNodes || [];
        const errors = replaceResult?.errors || [];
        const hasErrors = failedNodes.length > 0;
        const allSuccess = !hasErrors && successfulNodes.length > 0;
        let headline: {label: string; color: 'default' | 'success' | 'warning' | 'danger'} = {label: t('label.replaceNothing'), color: 'default'};
        if (allSuccess) {
            headline = {label: t('label.replaceSuccess'), color: 'success'};
        } else if (hasErrors && successfulNodes.length > 0) {
            headline = {label: t('label.replacePartialSuccess'), color: 'warning'};
        } else if (hasErrors) {
            headline = {label: t('label.replaceError'), color: 'danger'};
        }

        return (
            <>
                <ModalBody className={styles.modalCenteredBody}>
                    <div className={styles.modalCompleteSection}>
                        <Typography variant="heading" color={headline.color}>
                            {headline.label}
                        </Typography>

                        <div className={styles.modalResultSummary}>
                            <Chip
                                label={`${successfulNodes.length} ${t('label.successful')}`}
                                color="success"
                            />
                            <Chip
                                label={`${replaceResult?.totalPropertiesUpdated || 0} ${t('label.propertiesUpdated')}`}
                                color="accent"
                            />
                            {unchangedNodes.length > 0 && (
                                <Chip
                                    label={`${unchangedNodes.length} ${t('label.unchanged')}`}
                                    color="default"
                                />
                            )}
                            {hasErrors && (
                                <Chip
                                    label={`${failedNodes.length} ${t('label.failed')}`}
                                    color="danger"
                                />
                            )}
                        </div>

                        {hasErrors && errors.length > 0 && (
                            <div className={styles.modalErrorList}>
                                <Typography variant="subheading" weight="bold">
                                    {t('label.errors')}
                                </Typography>
                                {errors.map((err, errIdx) => (
                                    /* eslint-disable-next-line react/no-array-index-key */
                                    <Typography key={`error-${errIdx}`} variant="caption" color="danger" data-snr-role="replace-failure">
                                        {err.nodePath || err.nodeUuid}: {failureMessage(t, i18n.language, err)}
                                    </Typography>
                                ))}
                            </div>
                        )}
                    </div>
                </ModalBody>
                <ModalFooter>
                    <Button
                        label={t('label.close')}
                        size="big"
                        color="accent"
                        onClick={onReplaceComplete}
                    />
                </ModalFooter>
            </>
        );
    };

    const renderContent = () => {
        switch (step) {
            case 'review':
                return renderReview();

            case 'progress':
                return (
                    <ModalBody className={styles.modalCenteredBody}>
                        <div className={styles.modalProgressSection}>
                            <Loader size="big"/>
                            <Typography variant="body">
                                {t('label.replacingInProgress')}
                            </Typography>
                            <Loader size="small" className={styles.modalProgressBar}/>
                        </div>
                    </ModalBody>
                );

            case 'complete':
                return renderComplete();

            default:
                return null;
        }
    };

    const dialogTitle = (
        (step === 'review' && t('label.replaceTitle')) ||
        (step === 'progress' && t('label.replacingTitle')) ||
        (step === 'complete' && t('label.completeTitle')) ||
        ''
    );

    return (
        <Modal
            isOpen
            size="full"
            className={styles.replaceModal}
            onOpenChange={(open: boolean) => {
                if (!open && step !== 'progress') {
                    onClose();
                }
            }}
        >
            <div className={styles.modalShell}>
                <ModalHeader title={dialogTitle}/>
                {renderContent()}
            </div>
        </Modal>
    );
};
