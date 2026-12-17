import {useTranslation} from 'react-i18next';
import {Build, Chip, Lock} from '@jahia/moonstone';
import type {LockKind, LockStatus, WorkInProgress} from '../SearchAndReplace.types.ts';
import styles from './ItemStateBadges.module.scss';

interface LockBadgeProps {
    readonly status?: LockStatus | null;
    readonly kind?: LockKind | null;
    readonly owners?: string[] | null;
}

/** The lock of an item, as jContent shows it in its lists: nothing when it is not locked, a lock chip otherwise */
export const LockBadge = ({status, kind, owners}: LockBadgeProps) => {
    const {t} = useTranslation('search-and-replace');
    if (!status || status === 'NOT_LOCKED') {
        return null;
    }

    const label = t(`label.filterBar.lockStatuses.${status}`);
    // What jContent's content editor says of the lock, such as "Locked by snr-editor"
    const tooltip = kind === 'USER' && owners?.length ?
        t('label.lockTooltip.USER', {owners: owners.join(', '), interpolation: {escapeValue: false}}) :
        t(`label.lockTooltip.${kind && kind !== 'USER' ? kind : 'UNKNOWN'}`);
    return (
        <Chip
            className={styles.badge}
            label={label}
            title={tooltip}
            icon={<Lock/>}
            color={kind === 'MARKED_FOR_DELETION' ? 'danger' : 'default'}
            data-snr-role="lock-status"
            data-snr-lock={status}
        />
    );
};

interface WorkInProgressBadgeProps {
    readonly value?: WorkInProgress | null;
    readonly languages?: string[] | null;
}

/** The work in progress of an item in the language of the search, as jContent shows it: nothing when it is off */
export const WorkInProgressBadge = ({value, languages}: WorkInProgressBadgeProps) => {
    const {t} = useTranslation('search-and-replace');
    if (!value || value === 'OFF') {
        return null;
    }

    const tooltip = value === 'ALL_CONTENT' ?
        t('label.workInProgressTooltip.ALL_CONTENT') :
        t('label.workInProgressTooltip.LANGUAGE', {languages: (languages || []).join(', '), interpolation: {escapeValue: false}});
    return (
        <Chip
            className={styles.badge}
            label={t(`label.filterBar.workInProgressValues.${value}`)}
            title={tooltip}
            icon={<Build/>}
            color="warning"
            data-snr-role="work-in-progress"
            data-snr-wip={value}
        />
    );
};
