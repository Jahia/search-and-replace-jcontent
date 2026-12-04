import {useState, useCallback, useMemo} from 'react';
import type {ChangeEvent, ReactNode} from 'react';
import {useTranslation} from 'react-i18next';
import {useLazyQuery, useMutation} from '@apollo/client';
import {
    Button,
    Input,
    Typography,
    Chip,
    Loader,
    Modal,
    ModalBody,
    ModalFooter,
    ModalHeader,
    Pagination
} from '@jahia/moonstone';
import {PREVIEW_REPLACE_QUERY, REPLACE_IN_NODES_MUTATION} from '../SearchAndReplace.gql-queries.ts';
import type {NodePreview, PreviewReplaceData, ReplaceInNodesData, ReplaceResult, ResultRow} from '../SearchAndReplace.types.ts';
import {groupByItem, toPropertyRefs} from '../utils/rows.utils.ts';
import {PreviewItem} from './PreviewItem.tsx';
import styles from './ReplaceModal.module.scss';
import DOMPurify from 'dompurify';
import {PREVIEW_HTML_CONFIG, isHtmlContent, renderHighlightedText, sanitizeAndHighlightHtml} from '../utils/highlight.utils.tsx';

// Body and footer of the Moonstone Modal; the modal itself gives the title, Escape, focus and the portal.
const DialogContent = ({children}: {readonly children?: ReactNode}) => <ModalBody>{children}</ModalBody>;

const DialogContentText = ({children}: {readonly children?: ReactNode}) => <div>{children}</div>;

const DialogActions = ({children}: {readonly children?: ReactNode}) => <ModalFooter>{children}</ModalFooter>;

type Step = 'input' | 'preview' | 'progress' | 'complete';

// Items of the preview per page: about as many folded items as the dialog shows without scrolling
const DEFAULT_PREVIEW_ITEMS_PER_PAGE = 20;
const PREVIEW_ITEMS_PER_PAGE_OPTIONS = [10, 20, 50];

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
 * Replaces the term in the selected properties, after a preview, and reports the result per item
 */
export const ReplaceModal = ({isOpen, onClose, siteKey, selectedLanguage, selectedRows, searchTerm, matchCase, onReplaceComplete}: ReplaceModalProps) => {
    const {t} = useTranslation('search-and-replace');
    const [replacementTerm, setReplacementTerm] = useState('');
    const [step, setStep] = useState<Step>('input');
    const [replaceResult, setReplaceResult] = useState<ReplaceResult | null>(null);
    const [previewPage, setPreviewPage] = useState(1);
    const [previewItemsPerPage, setPreviewItemsPerPage] = useState(DEFAULT_PREVIEW_ITEMS_PER_PAGE);

    // The server computes the preview with the same rules as the replacement
    const [loadPreview, {data: previewResult, loading: previewLoading, error: previewError}] = useLazyQuery<PreviewReplaceData>(PREVIEW_REPLACE_QUERY, {
        fetchPolicy: 'network-only'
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
    // A page with no change says nothing of the other pages: the replacement stays possible
    const canReplace = !previewLoading && !previewError && (hasChanges || !isOnePage);

    const variables = useMemo(() => ({
        siteKey,
        properties,
        termToReplace: searchTerm,
        replacementTerm,
        language: selectedLanguage,
        searchMode: matchCase ? 'EXACT_MATCH' : 'CASE_INSENSITIVE'
    }), [siteKey, properties, searchTerm, replacementTerm, selectedLanguage, matchCase]);

    const handleExecuteReplace = useCallback(() => {
        setStep('progress');
        replaceInNodes({variables});
    }, [variables, replaceInNodes]);

    // The server computes the preview of the items of one page only; the replacement takes them all
    const loadPreviewPage = useCallback((page: number, itemsPerPage: number) => {
        setPreviewPage(page);
        setPreviewItemsPerPage(itemsPerPage);
        loadPreview({variables: {...variables, properties: items.slice((page - 1) * itemsPerPage, page * itemsPerPage).flat()}});
    }, [loadPreview, variables, items]);

    const handlePreview = useCallback(() => {
        loadPreviewPage(1, previewItemsPerPage);
        setStep('preview');
    }, [loadPreviewPage, previewItemsPerPage]);

    // The selected row of a previewed item: its name, type and path
    const rowOf = useCallback((preview: NodePreview) => selectedRows.find(item => item.uuid === preview.nodeUuid), [selectedRows]);

    // What changes in a folded result: how many of its properties, or that it has no preview
    const itemSummary = useCallback((preview: NodePreview) => {
        if (preview.error) {
            return t('label.previewItemError');
        }

        // One key per form, as the other counts of the screen: the i18next of jContent takes no plural suffix
        const count = (preview.propertyPreviews || []).length;
        return t(count === 1 ? 'label.previewItemOneProperty' : 'label.previewItemProperties', {count});
    }, [t]);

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

    // Render based on step: one branch per step of the dialog
    // eslint-disable-next-line complexity
    const renderContent = () => {
        switch (step) {
            case 'input':
                return (
                    <>
                        <DialogContent>
                            <DialogContentText>
                                <Typography variant="body">
                                    {t('label.replaceDescription', {
                                        count: selectedRows.length,
                                        term: searchTerm
                                    })}
                                </Typography>
                            </DialogContentText>

                            <div className={styles.modalReplaceInputSection}>
                                <Typography variant="caption" weight="bold">
                                    {t('label.searchTerm')}
                                </Typography>
                                <Input
                                    disabled
                                    value={searchTerm}
                                    className={styles.modalReplaceInput}
                                />

                                <Typography variant="caption" weight="bold">
                                    {t('label.replacementTerm')}
                                </Typography>
                                <Input
                                    autoFocus
                                    value={replacementTerm}
                                    placeholder={t('label.enterReplacementTerm')}
                                    className={styles.modalReplaceInput}
                                    onChange={(e: ChangeEvent<HTMLInputElement>) => setReplacementTerm(e.target.value)}
                                />
                            </div>

                        </DialogContent>
                        <DialogActions>
                            <Button
                                label={t('label.cancel')}
                                variant="outlined"
                                onClick={onClose}
                            />
                            <Button
                                label={t('label.preview')}
                                color="accent"
                                isDisabled={!replacementTerm.trim() || properties.length === 0}
                                onClick={handlePreview}
                            />
                        </DialogActions>
                    </>
                );

            case 'preview':
                return (
                    <>
                        <DialogContent>
                            <DialogContentText>
                                <Typography variant="body">
                                    {t('label.previewDescription')}
                                </Typography>
                                {!isOnePage && (
                                    <Typography variant="body">
                                        {t('label.previewEveryPage', {count: items.length})}
                                    </Typography>
                                )}
                            </DialogContentText>

                            <div className={styles.modalPreviewSection}>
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
                                                    <div key={`${preview.nodeUuid}-${prop.label}`} className={styles.modalPreviewProperty}>
                                                        <Typography variant="caption" weight="bold">
                                                            {prop.label || prop.name}
                                                        </Typography>
                                                        <div className={styles.modalPreviewValues}>
                                                            <div className={styles.modalPreviewValueItem}>
                                                                <Chip label={t('label.before')}/>
                                                                {renderPreviewValue(prop.currentValue, searchTerm, styles.modalOldValue)}
                                                            </div>
                                                            <div className={styles.modalPreviewValueItem}>
                                                                <Chip label={t('label.after')} color="accent"/>
                                                                {renderPreviewValue(prop.newValue, replacementTerm || searchTerm, styles.modalNewValue)}
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}
                                            </PreviewItem>
                                        );
                                    })}
                            </div>
                        </DialogContent>
                        {/* Under the list and outside its scroll, so a page change needs no scroll */}
                        <Pagination
                            className={styles.modalPagination}
                            currentPage={previewPage}
                            itemsPerPage={previewItemsPerPage}
                            itemsPerPageOptions={PREVIEW_ITEMS_PER_PAGE_OPTIONS}
                            totalOfItems={items.length}
                            i18n={{itemsPerPage: t('label.previewItemsPerPage'), of: t('label.of')}}
                            onPageChange={page => loadPreviewPage(page, previewItemsPerPage)}
                            onItemsPerPageChange={size => loadPreviewPage(1, size)}
                        />
                        <DialogActions>
                            <Button
                                label={t('label.back')}
                                variant="outlined"
                                onClick={() => setStep('input')}
                            />
                            <Button
                                label={t('label.executeReplace')}
                                color="accent"
                                isDisabled={!canReplace}
                                onClick={handleExecuteReplace}
                            />
                        </DialogActions>
                    </>
                );

            case 'progress':
                return (
                    <DialogContent>
                        <div className={styles.modalProgressSection}>
                            <Loader size="big"/>
                            <Typography variant="body">
                                {t('label.replacingInProgress')}
                            </Typography>
                            <Loader size="small" className={styles.modalProgressBar}/>
                        </div>
                    </DialogContent>
                );

            case 'complete': {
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
                        <DialogContent>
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
                        </DialogContent>
                        <DialogActions>
                            <Button
                                label={t('label.close')}
                                color="accent"
                                onClick={handleComplete}
                            />
                        </DialogActions>
                    </>
                );
            }

            default:
                return null;
        }
    };

    const dialogTitle = (
        (step === 'input' && t('label.replaceTitle')) ||
        (step === 'preview' && t('label.previewTitle')) ||
        (step === 'progress' && t('label.replacingTitle')) ||
        (step === 'complete' && t('label.completeTitle')) ||
        ''
    );

    return (
        <Modal
            isOpen={isOpen}
            size="full"
            className={step === 'preview' ? `${styles.replaceModal} ${styles.replaceModalPreview}` : styles.replaceModal}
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
