import {useState} from 'react';
import type {ReactNode} from 'react';
import {ChevronRight, Pill, Typography} from '@jahia/moonstone';
import styles from './PreviewItem.module.scss';

const MAX_PATH_LENGTH = 80;

const shortenPath = (path: string): string => {
    if (path.length <= MAX_PATH_LENGTH) {
        return path;
    }

    const end = path.slice(path.length - (MAX_PATH_LENGTH - 1));
    const folder = end.indexOf('/');
    return `…${folder > 0 ? end.slice(folder) : end}`;
};

interface PreviewItemProps {
    readonly id: string;
    readonly name: string;
    readonly typeLabel?: string | null;
    readonly nodeType?: string | null;
    readonly path?: string | null;
    readonly summary: string;
    readonly marks?: ReactNode;
    readonly isDefaultExpanded?: boolean;
    readonly children?: ReactNode;
}

// Moonstone's Collapsible takes a string label only, hence this header
export const PreviewItem = ({id, name, typeLabel, nodeType, path, summary, marks, isDefaultExpanded = false, children}: PreviewItemProps) => {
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
                {marks}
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
