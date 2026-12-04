import {useState} from 'react';
import type {ReactNode} from 'react';
import {ChevronRight, Pill, Typography} from '@jahia/moonstone';
import styles from './PreviewItem.module.scss';

// Longer paths keep their end: the name of the item and its folders
const MAX_PATH_LENGTH = 80;

/** The end of a path, at most MAX_PATH_LENGTH characters with the ellipsis, from a folder boundary when it can */
const shortenPath = (path: string): string => {
    if (path.length <= MAX_PATH_LENGTH) {
        return path;
    }

    const end = path.slice(path.length - (MAX_PATH_LENGTH - 1));
    const folder = end.indexOf('/');
    return `…${folder > 0 ? end.slice(folder) : end}`;
};

interface PreviewItemProps {
    /** Unique in the dialog: names the region the header opens */
    readonly id: string;
    readonly name: string;
    /** The label of the content type, shown as a badge next to the name */
    readonly typeLabel?: string | null;
    /** The node type, such as jnt:text, on hover of the badge */
    readonly nodeType?: string | null;
    readonly path?: string | null;
    /** What changes in the item, after its name */
    readonly summary: string;
    readonly isDefaultExpanded?: boolean;
    readonly children?: ReactNode;
}

/**
 * One item of the replace preview: a header with its name, type, summary and path, folded by default.
 * Moonstone's Collapsible takes a string label only, hence this header.
 */
export const PreviewItem = ({id, name, typeLabel, nodeType, path, summary, isDefaultExpanded = false, children}: PreviewItemProps) => {
    const [isExpanded, setExpanded] = useState(isDefaultExpanded);
    const type = typeLabel || nodeType;

    return (
        <div className={styles.previewItem} data-snr-role="preview-item">
            <div className={isExpanded ? `${styles.header} ${styles.headerExpanded}` : styles.header}>
                <button
                    type="button"
                    className={styles.toggle}
                    aria-expanded={isExpanded}
                    aria-controls={id}
                    onClick={() => setExpanded(!isExpanded)}
                >
                    <ChevronRight size="big" className={isExpanded ? `${styles.chevron} ${styles.chevronExpanded}` : styles.chevron}/>
                    <Typography isNowrap component="span" variant="heading" className={styles.name}>{name}</Typography>
                    {/* A space between the parts, which a flex row does not render: the button reads as words */}
                    {' '}
                    {type && <Pill className={styles.type} title={nodeType || undefined} data-snr-role="preview-item-type">{type}</Pill>}
                    {' '}
                    <Typography isNowrap component="span" variant="caption" className={styles.summary}>{summary}</Typography>
                </button>
                {path && (
                    <Typography isNowrap component="span" variant="caption" className={styles.path} title={path} data-snr-role="preview-item-path">
                        {shortenPath(path)}
                    </Typography>
                )}
            </div>
            <div id={id} hidden={!isExpanded} className={styles.content}>
                {children}
            </div>
        </div>
    );
};

export default PreviewItem;
