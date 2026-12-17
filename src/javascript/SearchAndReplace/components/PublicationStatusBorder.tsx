import type {ReactElement} from 'react';
import {useTranslation} from 'react-i18next';
import {CloudCheck, Delete, File, NoCloud, Typography} from '@jahia/moonstone';
import type {PublicationStatus, ResultRow} from '../SearchAndReplace.types.ts';
import styles from './PublicationStatusBorder.module.scss';

// The colour class and the icon of each status, as jContent's lists show them
const STATUSES: Record<PublicationStatus, {className: string; icon: ReactElement}> = {
    NEVER_PUBLISHED: {className: styles.notPublished, icon: <NoCloud/>},
    UNPUBLISHED: {className: styles.unPublished, icon: <NoCloud/>},
    MARKED_FOR_DELETION: {className: styles.markedForDeletion, icon: <Delete/>},
    PUBLISHED: {className: styles.published, icon: <CloudCheck/>},
    MODIFIED: {className: styles.modified, icon: <File/>}
};

const formatTimestamp = (value: string | null | undefined, language: string) => (
    value ? new Intl.DateTimeFormat(language, {dateStyle: 'long', timeStyle: 'short'}).format(new Date(value)) : '?'
);

interface PublicationStatusBorderProps {
    readonly row: ResultRow;
}

/**
 * The publication status of a row on its left edge, as jContent shows it: a coloured border that opens, under the
 * pointer, on who set the status and when.
 */
export const PublicationStatusBorder = ({row}: PublicationStatusBorderProps) => {
    const {t, i18n} = useTranslation('search-and-replace');
    const status = row.publicationStatus;
    if (!status) {
        return null;
    }

    const {className, icon} = STATUSES[status];
    const details = t(`label.publicationStatusDetails.${status}`, {
        userName: row.publicationStatusUser || '?',
        timestamp: formatTimestamp(row.publicationStatusDate, i18n.language)
    });

    return (
        <div
            className={styles.root}
            data-snr-role="publication-status"
            data-snr-status={status}
        >
            <div className={`${styles.border} ${className}`} data-snr-role="publication-status-border"/>
            <div className={`${styles.details} ${className}`} data-snr-role="publication-status-details">
                {icon}
                <Typography isNowrap variant="caption" component="span">{details}</Typography>
            </div>
        </div>
    );
};
