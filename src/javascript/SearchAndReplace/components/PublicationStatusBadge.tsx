import type {ComponentProps, ReactElement} from 'react';
import {useTranslation} from 'react-i18next';
import {Chip, CloudCheck, Delete, Modified, NoCloud} from '@jahia/moonstone';
import type {PublicationStatus} from '../SearchAndReplace.types.ts';
import styles from './PublicationStatusBadge.module.scss';

type ChipColor = ComponentProps<typeof Chip>['color'];

// The colours and icons of jContent's status chips: grey for an item not in live, then green, orange and red
const BADGES: Record<PublicationStatus, {color: ChipColor; icon: ReactElement}> = {
    NEVER_PUBLISHED: {color: 'default', icon: <NoCloud/>},
    UNPUBLISHED: {color: 'default', icon: <NoCloud/>},
    MARKED_FOR_DELETION: {color: 'danger', icon: <Delete/>},
    PUBLISHED: {color: 'success', icon: <CloudCheck/>},
    MODIFIED: {color: 'warning', icon: <Modified/>}
};

interface PublicationStatusBadgeProps {
    readonly status?: PublicationStatus | null;
}

/** The publication status of an item, with the label of the publication status filter */
export const PublicationStatusBadge = ({status}: PublicationStatusBadgeProps) => {
    const {t} = useTranslation('search-and-replace');
    if (!status) {
        return null;
    }

    const label = t(`label.filterBar.publicationStatuses.${status}`);
    return (
        <Chip
            className={styles.badge}
            label={label}
            title={label}
            data-snr-role="publication-status"
            data-snr-status={status}
            {...BADGES[status]}
        />
    );
};
