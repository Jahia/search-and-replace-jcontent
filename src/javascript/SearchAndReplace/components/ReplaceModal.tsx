import {useState, useCallback, useMemo} from 'react';
import type {ChangeEvent, KeyboardEvent} from 'react';
import {useTranslation} from 'react-i18next';
import {useLazyQuery, useMutation} from '@apollo/client';
import {
    Banner,
    Button,
    Chip,
    EmptyData,
    Input,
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
    PreviewReplaceData,
    PreviewReplaceSummaryData,
    PropertyPreview,
    ReplaceInNodesData,
    ReplaceResult,
    ResultRow
} from '../SearchAndReplace.types.ts';
import {groupByItem, toPropertyRefs} from '../utils/rows.utils.ts';
import {PreviewItem} from './PreviewItem.tsx';
import styles from './ReplaceModal.module.scss';
import DOMPurify from 'dompurify';
import {PREVIEW_HTML_CONFIG, isHtmlContent, renderHighlightedText, sanitizeAndHighlightHtml} from '../utils/highlight.utils.tsx';

type Step = 'review' | 'progress' | 'complete';

// Items of the preview per page: about as many folded items as the dialog shows without scrolling
const DEFAULT_PREVIEW_ITEMS_PER_PAGE = 20;
const PREVIEW_ITEMS_PER_PAGE_OPTIONS = [10, 20, 50];

// The display name of a property, then its technical name: "Title (jcr:title)"; the technical name alone when they are the same
const propertyLabel = (prop: PropertyPreview) => (prop.label && prop.label !== prop.name ? `${prop.label} (${prop.name})` : prop.name);

interface ReplaceModalProps {
    readonly isOpen: boolean;
    readonly onClose: () => void;
    readonly siteKey: string;
    readonly selectedLanguage: string;
    /** The selected rows: each names one property of one item */
    readonly selectedRows: ResultRow[];
    readonly searchTerm: string;
    /** Match case of the search: the preview and the replacement keep it */
    readonly matchCase: boolean;
    readonly onReplaceComplete: () => void;
}

/**
 * Replace Modal Component
 * One dialog: the terms on top, the server preview of the selected properties below, then the
 * replacement of the term the preview shows, and its result per item
 */
export const ReplaceModal = ({isOpen, onClose, siteKey, selectedLanguage, selectedRows, searchTerm, matchCase, onReplaceComplete}: ReplaceModalProps) => {
    const {t} = useTranslation('search-and-replace');
    const [replacementTerm, setReplacementTerm] = useState('');
    // The replacement term of the preview shown: null before the first preview
    const [previewedTerm, setPreviewedTerm] = useState<string | null>(null);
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

    // Replace mutation
    const [replaceInNodes] = useMutation<ReplaceInNodesData>(REPLACE_IN_NODES_MUTATION, {
        onCompleted: data => {
            setReplaceResult(data.searchAndReplace.replaceInNodes);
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
    const previews = previewResult?.searchAndReplace?.previewReplace || [];
    const hasChanges = previews.some(preview => (preview.propertyPreviews || []).length > 0);
    const isPreviewShown = previewedTerm !== null;
    const shownTerm = previewedTerm ?? '';
    // The editor changed the term after the preview: the preview no longer shows what Replace would do
    const isPreviewOutdated = isPreviewShown && previewedTerm !== replacementTerm;
    const canPreview = replacementTerm.trim() !== '' && properties.length > 0;
    // Replace runs the term of the preview shown, never another one. A page with no change says nothing
    // of the other pages: the replacement stays possible.
    const canReplace = isPreviewShown && !isPreviewOutdated && !previewLoading && !previewError && !summaryError && (hasChanges || !isOnePage);

    const baseVariables = useMemo(() => ({
        siteKey,
        properties,
        termToReplace: searchTerm,
        language: selectedLanguage,
        searchMode: matchCase ? 'EXACT_MATCH' : 'CASE_INSENSITIVE'
    }), [siteKey, properties, searchTerm, selectedLanguage, matchCase]);

    const handleExecuteReplace = useCallback(() => {
        if (!canReplace) {
            return;
        }

        setStep('progress');
        replaceInNodes({variables: {...baseVariables, replacementTerm: shownTerm}});
    }, [canReplace, shownTerm, baseVariables, replaceInNodes]);

    // The server computes the preview of the items of one page only; the replacement takes them all
    const loadPreviewPage = useCallback((term: string, page: number, itemsPerPage: number) => {
        setPreviewedTerm(term);
        setPreviewPage(page);
        setPreviewItemsPerPage(itemsPerPage);
        loadPreview({variables: {...baseVariables, replacementTerm: term, properties: items.slice((page - 1) * itemsPerPage, page * itemsPerPage).flat()}});
    }, [loadPreview, baseVariables, items]);

    const handlePreview = useCallback(() => {
        if (canPreview) {
            loadPreviewPage(replacementTerm, 1, previewItemsPerPage);
            loadSummary({variables: {...baseVariables, replacementTerm}});
        }
    }, [canPreview, loadPreviewPage, loadSummary, baseVariables, replacementTerm, previewItemsPerPage]);

    // Enter in the replacement field previews, as the Preview button does
    const handleReplacementKeyDown = useCallback((event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            handlePreview();
        }
    }, [handlePreview]);

    // The selected row of a previewed item: its name, type and path
    const rowOf = useCallback((preview: NodePreview) => selectedRows.find(item => item.uuid === preview.nodeUuid), [selectedRows]);

    // One key per form, as the other counts of the screen: the i18next of jContent takes no plural suffix
    const countOf = useCallback((count: number, oneKey: string, manyKey: string) => t(count === 1 ? oneKey : manyKey, {count}), [t]);
    const occurrencesOf = useCallback((count: number) => countOf(count, 'label.countOneOccurrence', 'label.countOccurrences'), [countOf]);
    const propertiesOf = useCallback((count: number) => countOf(count, 'label.countOneProperty', 'label.countProperties'), [countOf]);

    // What changes in a folded result: the occurrences replaced and the properties that hold them, or that it has no preview
    const itemSummary = useCallback((preview: NodePreview) => {
        if (preview.error) {
            return t('label.previewItemError');
        }

        const propertyPreviews = preview.propertyPreviews || [];
        return t('label.previewItemCounts', {
            occurrences: occurrencesOf(propertyPreviews.reduce((sum, prop) => sum + prop.occurrences, 0)),
            properties: propertiesOf(propertyPreviews.length)
        });
    }, [t, occurrencesOf, propertiesOf]);

    const summary = summaryResult?.searchAndReplace?.previewReplaceSummary;
    const isSummaryShown = isPreviewShown && !summaryLoading && !summaryError && Boolean(summary?.occurrences);

    const renderPreviewValue = useCallback((value: string | null | undefined, highlightTerm: string, valueClassName: string) => {
        if (isHtmlContent(value)) {
            // Rich text from the repository, sanitized with an allowlist before it is rendered:
            // nosemgrep: jahia-react-dangerouslysetinnerhtml-unsanitized - value passes DOMPurify.sanitize with PREVIEW_HTML_CONFIG (formatting tags only, no attribute but class)
            return (
                <div
                    /* eslint-disable-next-line react/no-danger */
                    dangerouslySetInnerHTML={{__html: DOMPurify.sanitize(sanitizeAndHighlightHtml(value, highlightTerm, styles.highlight, matchCase), PREVIEW_HTML_CONFIG)}}
                    className={`${valueClassName} ${styles.modalPreviewHtml}`}
                />
            );
        }

        return (
            <Typography variant="body" className={valueClassName}>
                {renderHighlightedText(value, highlightTerm, styles.highlight, 'preview', matchCase)}
            </Typography>
        );
    }, [matchCase]);

    // Complete and close
    const handleComplete = useCallback(() => {
        onReplaceComplete();
        onClose();
    }, [onReplaceComplete, onClose]);

    // The list of the preview shown, one folded card per item that changes or has no preview
    const renderPreviewList = () => (
        <div className={isPreviewOutdated ? `${styles.modalPreviewSection} ${styles.modalPreviewOutdated}` : styles.modalPreviewSection} data-snr-role="preview-list">
            {previewLoading && <Loader/>}
            {previewError && (
                <Typography variant="body" color="danger">{previewError.message}</Typography>
            )}
            {!previewLoading && !previewError && !hasChanges && (
                <Typography variant="body">{t(isOnePage ? 'label.previewNothing' : 'label.previewNothingOnPage')}</Typography>
            )}
            {!previewLoading && previews
                .filter(preview => preview.error || (preview.propertyPreviews || []).length > 0)
                .map(preview => {
                    const row = rowOf(preview);
                    return (
                        // Folded by default; an item the server could not preview opens on its error
                        <PreviewItem
                            key={preview.nodeUuid}
                            id={`snr-preview-${preview.nodeUuid}`}
                            name={row?.displayName || row?.name || preview.nodePath || preview.nodeUuid}
                            typeLabel={row?.nodeTypeLabel}
                            nodeType={row?.nodeType}
                            path={row?.path || preview.nodePath}
                            summary={itemSummary(preview)}
                            isDefaultExpanded={Boolean(preview.error)}
                        >
                            {preview.error && (
                                <Typography variant="caption" color="danger">{preview.error}</Typography>
                            )}
                            {(preview.propertyPreviews || []).map(prop => (
                                <div key={`${preview.nodeUuid}-${prop.name}`} className={styles.modalPreviewProperty} data-snr-role="preview-property">
                                    <Typography variant="body" weight="bold">
                                        {propertyLabel(prop)}
                                    </Typography>
                                    {/* The current value on the left, the new value on the right */}
                                    <div className={styles.modalPreviewValues}>
                                        {renderPreviewValue(prop.currentValue, searchTerm, styles.modalOldValue)}
                                        {renderPreviewValue(prop.newValue, shownTerm || searchTerm, styles.modalNewValue)}
                                    </div>
                                </div>
                            ))}
                        </PreviewItem>
                    );
                })}
        </div>
    );

    // The terms on top, the preview below; Replace in the footer
    const renderReview = () => (
        <>
            <ModalBody className={styles.modalReviewBody}>
                <section className={`${styles.card} ${styles.termsCard}`} aria-labelledby="snr-replace-terms-heading" data-snr-role="replace-terms">
                    <Typography component="h3" variant="heading" id="snr-replace-terms-heading">
                        {selectedRows.length === 1 ? t('label.replaceInOneProperty') : t('label.replaceInProperties', {count: selectedRows.length})}
                    </Typography>
                    <div className={styles.termsRow}>
                        <div className={styles.termField}>
                            <Typography component="label" htmlFor="snr-search-term" variant="caption" weight="bold">
                                {t('label.searchTerm')}
                            </Typography>
                            <Input isReadOnly id="snr-search-term" size="big" value={searchTerm}/>
                        </div>
                        <div className={styles.termField}>
                            <Typography component="label" htmlFor="snr-replacement-term" variant="caption" weight="bold">
                                {t('label.replacementTerm')}
                            </Typography>
                            <Input
                                autoFocus
                                id="snr-replacement-term"
                                size="big"
                                value={replacementTerm}
                                placeholder={t('label.enterReplacementTerm')}
                                onChange={(e: ChangeEvent<HTMLInputElement>) => setReplacementTerm(e.target.value)}
                                onKeyDown={handleReplacementKeyDown}
                            />
                        </div>
                        <Button
                            label={t('label.preview')}
                            size="big"
                            color="accent"
                            isDisabled={!canPreview}
                            data-snr-role="preview"
                            onClick={handlePreview}
                        />
                    </div>
                </section>

                <section className={`${styles.card} ${styles.previewCard}`} aria-labelledby="snr-replace-preview-heading" aria-busy={previewLoading} data-snr-role="replace-preview">
                    <Typography component="h3" variant="heading" id="snr-replace-preview-heading">
                        {t('label.previewTitle')}
                    </Typography>
                    {/* What the replacement changes on every page, above the page shown */}
                    {isSummaryShown && summary && (
                        <Typography variant="body" weight="bold" className={isPreviewOutdated ? styles.modalPreviewOutdated : undefined} data-snr-role="preview-summary">
                            {t('label.previewSummary', {
                                occurrences: occurrencesOf(summary.occurrences),
                                properties: propertiesOf(summary.properties),
                                items: countOf(summary.items, 'label.countOneItem', 'label.countItems')
                            })}
                        </Typography>
                    )}
                    {isPreviewShown && summaryError && (
                        <Typography variant="body" color="danger" data-snr-role="preview-summary-error">
                            {t('label.previewSummaryError', {message: summaryError.message})}
                        </Typography>
                    )}
                    {!isPreviewShown && (
                        <EmptyData className={styles.previewEmpty} message={t('label.previewHint')}/>
                    )}
                    {isPreviewOutdated && (
                        <Banner variant="warning" title={t('label.previewOutdatedTitle')} data-snr-role="preview-outdated">
                            {t('label.previewOutdated')}
                        </Banner>
                    )}
                    {isPreviewShown && !isOnePage && (
                        <Typography variant="body">
                            {t('label.previewEveryPage', {count: items.length})}
                        </Typography>
                    )}
                    {isPreviewShown && renderPreviewList()}
                    {/* Under the list and outside its scroll, so a page change needs no scroll. A page keeps the term of the preview shown. */}
                    {isPreviewShown && (
                        <Pagination
                            className={styles.modalPagination}
                            currentPage={previewPage}
                            itemsPerPage={previewItemsPerPage}
                            itemsPerPageOptions={PREVIEW_ITEMS_PER_PAGE_OPTIONS}
                            totalOfItems={items.length}
                            i18n={{itemsPerPage: t('label.previewItemsPerPage'), of: t('label.of')}}
                            onPageChange={page => loadPreviewPage(shownTerm, page, previewItemsPerPage)}
                            onItemsPerPageChange={size => loadPreviewPage(shownTerm, 1, size)}
                        />
                    )}
                </section>
            </ModalBody>
            <ModalFooter>
                <Button
                    label={t('label.cancel')}
                    size="big"
                    variant="outlined"
                    data-snr-role="cancel-replace"
                    onClick={onClose}
                />
                <Button
                    label={t('label.executeReplace')}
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
                                    <Typography key={`error-${errIdx}`} variant="caption" color="danger">
                                        {err.nodePath || err.nodeUuid}: {err.message}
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
                        onClick={handleComplete}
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
            isOpen={isOpen}
            size="full"
            className={styles.replaceModal}
            onOpenChange={(open: boolean) => {
                // A running replacement cannot be dismissed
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

export default ReplaceModal;
