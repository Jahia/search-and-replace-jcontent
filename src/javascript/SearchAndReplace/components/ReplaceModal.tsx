import {useState, useCallback, useEffect, useMemo} from 'react';
import type {ChangeEvent, ReactNode} from 'react';
import {useTranslation} from 'react-i18next';
import {useLazyQuery, useMutation} from '@apollo/client';
import {
    Button,
    Input,
    Typography,
    CheckboxItem,
    Chip,
    Loader,
    Modal,
    ModalBody,
    ModalFooter,
    ModalHeader
} from '@jahia/moonstone';
import {PREVIEW_REPLACE_QUERY, REPLACE_IN_NODES_MUTATION} from '../SearchAndReplace.gql-queries.ts';
import type {MatchingProperty, NodePreview, PreviewReplaceData, ReplaceInNodesData, ReplaceResult, SearchNode} from '../SearchAndReplace.types.ts';
import styles from './ReplaceModal.module.scss';
import DOMPurify from 'dompurify';
import {PREVIEW_HTML_CONFIG, isHtmlContent, renderHighlightedText, sanitizeAndHighlightHtml} from '../utils/highlight.utils.tsx';

// Body and footer of the Moonstone Modal; the modal itself gives the title, Escape, focus and the portal.
const DialogContent = ({children}: {readonly children?: ReactNode}) => <ModalBody>{children}</ModalBody>;

const DialogContentText = ({children}: {readonly children?: ReactNode}) => <div>{children}</div>;

const DialogActions = ({children}: {readonly children?: ReactNode}) => <ModalFooter>{children}</ModalFooter>;

type Step = 'input' | 'preview' | 'progress' | 'complete';

interface ReplaceModalProps {
    readonly isOpen: boolean;
    readonly onClose: () => void;
    readonly siteKey: string;
    readonly selectedLanguage: string;
    readonly selectedNodes: string[];
    readonly selectedNodeData?: SearchNode[];
    readonly searchTerm: string;
    readonly onReplaceComplete: () => void;
}

/**
 * Replace Modal Component
 * Handles the replacement operation with preview and progress
 */
export const ReplaceModal = ({isOpen, onClose, siteKey, selectedLanguage, selectedNodes, selectedNodeData, searchTerm, onReplaceComplete}: ReplaceModalProps) => {
    const {t} = useTranslation('search-and-replace');
    const [replacementTerm, setReplacementTerm] = useState('');
    const [selectedProperties, setSelectedProperties] = useState<Set<string>>(new Set());
    const [selectAllProps, setSelectAllProps] = useState(true);
    const [step, setStep] = useState<Step>('input');
    const [replaceResult, setReplaceResult] = useState<ReplaceResult | null>(null);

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
                failedNodes: selectedNodes,
                totalPropertiesUpdated: 0,
                errors: [{message: error.message}]
            });
            setStep('complete');
        }
    });

    // The selected rows, as the search returned them
    const nodesData = useMemo(() => (selectedNodeData || []).filter(node => node && node.uuid), [selectedNodeData]);
    const previews = previewResult?.searchAndReplace?.previewReplace || [];
    const hasChanges = previews.some(preview => (preview.propertyPreviews || []).length > 0);

    // Collect all unique properties
    const allProperties = useMemo(() => {
        const propsMap = new Map<string, string>();
        nodesData.forEach(node => {
            (node.matchingProperties || []).filter((prop): prop is MatchingProperty => Boolean(prop && prop.name)).forEach(prop => {
                if (prop.replaceable) {
                    if (!propsMap.has(prop.name)) {
                        propsMap.set(prop.name, prop.label || prop.name);
                    }
                }
            });
        });
        return Array.from(propsMap.entries()).map(([name, label]) => ({name, label}));
    }, [nodesData]);

    // Matches the replacement never changes, listed apart and never selectable
    const readOnlyMatches = useMemo(() => nodesData.flatMap(node => (node.matchingProperties || [])
        .filter((prop): prop is MatchingProperty => Boolean(prop && prop.name && !prop.replaceable))
        .map(prop => ({
            key: `${node.uuid}-${prop.label}`,
            node: node.displayName || node.name,
            label: prop.label || prop.name,
            reason: prop.notReplaceableReason === 'DIFFERENT_SPELLING' ?
                'label.reasonDifferentSpelling' :
                'label.reasonNotATextField'
        }))), [nodesData]);

    // Initialize selected properties
    useEffect(() => {
        if (selectAllProps) {
            setSelectedProperties(new Set(allProperties.map(property => property.name)));
        }
    }, [allProperties, selectAllProps]);

    // Handle property selection
    const handlePropertyToggle = useCallback((propName: string, checked: boolean) => {
        setSelectedProperties(prev => {
            const newSet = new Set(prev);
            if (checked) {
                newSet.add(propName);
            } else {
                newSet.delete(propName);
                setSelectAllProps(false);
            }

            return newSet;
        });
    }, []);

    // Handle select all properties
    const handleSelectAllProps = useCallback((checked: boolean) => {
        setSelectAllProps(checked);
        if (checked) {
            setSelectedProperties(new Set(allProperties.map(property => property.name)));
        } else {
            setSelectedProperties(new Set());
        }
    }, [allProperties]);

    // Execute replace
    const handleExecuteReplace = useCallback(() => {
        setStep('progress');
        replaceInNodes({
            variables: {
                siteKey,
                nodeUuids: selectedNodes,
                termToReplace: searchTerm,
                replacementTerm,
                language: selectedLanguage,
                propertiesToReplace: Array.from(selectedProperties),
                searchMode: 'CASE_INSENSITIVE'
            }
        });
    }, [siteKey, selectedNodes, searchTerm, replacementTerm, selectedLanguage, selectedProperties, replaceInNodes]);

    const handlePreview = useCallback(() => {
        loadPreview({
            variables: {
                siteKey,
                nodeUuids: selectedNodes,
                termToReplace: searchTerm,
                replacementTerm,
                language: selectedLanguage,
                propertiesToReplace: Array.from(selectedProperties),
                searchMode: 'CASE_INSENSITIVE'
            }
        });
        setStep('preview');
    }, [loadPreview, siteKey, selectedNodes, searchTerm, replacementTerm, selectedLanguage, selectedProperties]);

    const nodeLabel = useCallback((preview: NodePreview) => {
        const node = nodesData.find(item => item.uuid === preview.nodeUuid);
        return node?.displayName || node?.name || preview.nodePath || preview.nodeUuid;
    }, [nodesData]);

    const renderPreviewValue = useCallback((value: string | null | undefined, highlightTerm: string, valueClassName: string) => {
        if (isHtmlContent(value)) {
            // Rich text from the repository, sanitized with an allowlist before it is rendered:
            // nosemgrep: jahia-react-dangerouslysetinnerhtml-unsanitized - value passes DOMPurify.sanitize with PREVIEW_HTML_CONFIG (formatting tags only, no attribute but class)
            return (
                <div
                    /* eslint-disable-next-line react/no-danger */
                    dangerouslySetInnerHTML={{__html: DOMPurify.sanitize(sanitizeAndHighlightHtml(value, highlightTerm, styles.highlight), PREVIEW_HTML_CONFIG)}}
                    className={`${valueClassName} ${styles.modalPreviewHtml}`}
                />
            );
        }

        return (
            <Typography variant="body" className={valueClassName}>
                {renderHighlightedText(value, highlightTerm, styles.highlight, 'preview')}
            </Typography>
        );
    }, []);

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
                                        count: selectedNodes.length,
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

                            <div className={styles.modalPropertiesSelection}>
                                <div className={styles.modalPropertiesHeader}>
                                    <Typography variant="subheading" weight="bold">
                                        {t('label.selectPropertiesToReplace')}
                                    </Typography>
                                    <CheckboxItem
                                        id="replace-all-properties"
                                        value="__all__"
                                        label={t('label.selectAll')}
                                        checked={selectAllProps}
                                        onChange={(_event: unknown, _value: unknown, checked: boolean) => handleSelectAllProps(checked)}
                                    />
                                </div>
                                <div className={styles.modalPropertiesList}>
                                    {allProperties.map(property => (
                                        <CheckboxItem
                                            key={property.name}
                                            id={`replace-property-${property.name}`}
                                            value={property.name}
                                            label={property.label}
                                            checked={selectedProperties.has(property.name)}
                                            isDisabled={selectAllProps}
                                            onChange={(_event: unknown, value: string, checked: boolean) => handlePropertyToggle(value, checked)}
                                        />
                                    ))}
                                </div>
                            </div>
                            {readOnlyMatches.length > 0 && (
                                <div className={styles.modalReadOnly} role="group" aria-labelledby="snr-not-updated-heading">
                                    <Typography variant="subheading" weight="bold" id="snr-not-updated-heading">
                                        {t('label.notUpdatedHeading', {count: readOnlyMatches.length})}
                                    </Typography>
                                    <Typography variant="caption">{t('label.notUpdatedDescription')}</Typography>
                                    <ul className={styles.modalReadOnlyList}>
                                        {readOnlyMatches.map(item => (
                                            <li key={item.key}>
                                                <Typography variant="caption">
                                                    <strong>{item.label}</strong>{' - '}{item.node}{' - '}<em>{t(item.reason)}</em>
                                                </Typography>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}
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
                                isDisabled={!replacementTerm.trim() || selectedProperties.size === 0}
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
                            </DialogContentText>

                            <div className={styles.modalPreviewSection}>
                                {previewLoading && <Loader/>}
                                {previewError && (
                                    <Typography variant="body" color="danger">{previewError.message}</Typography>
                                )}
                                {!previewLoading && !previewError && !hasChanges && (
                                    <Typography variant="body">{t('label.previewNothing')}</Typography>
                                )}
                                {!previewLoading && previews
                                    .filter(preview => preview.error || (preview.propertyPreviews || []).length > 0)
                                    .map(preview => (
                                        <div key={preview.nodeUuid} className={styles.modalPreviewNode}>
                                            <Typography variant="subheading" weight="bold">
                                                {nodeLabel(preview)}
                                            </Typography>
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
                                        </div>
                                    ))}
                            </div>
                        </DialogContent>
                        <DialogActions>
                            <Button
                                label={t('label.back')}
                                variant="outlined"
                                onClick={() => setStep('input')}
                            />
                            <Button
                                label={t('label.executeReplace')}
                                color="accent"
                                isDisabled={previewLoading || !hasChanges}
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
            size="large"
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
