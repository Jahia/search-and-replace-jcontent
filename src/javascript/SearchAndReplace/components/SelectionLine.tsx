import {useTranslation} from 'react-i18next';
import type {TFunction} from 'i18next';
import {Typography} from '@jahia/moonstone';
import styles from './SelectionLine.module.scss';
import type {SelectionLineState} from '../utils/selection.utils.ts';

interface SelectionLineProps {
    readonly state: SelectionLineState | null;
    /** Rows that can be replaced, on every page */
    readonly selectable: number;
    /** Every result can be replaced: the line drops "that can be replaced" */
    readonly isEveryRowSelectable: boolean;
    readonly onSelectAll: () => void;
    readonly onClear: () => void;
}

// One key per form, as the other counts of the screen: the i18next of jContent takes no plural suffix
const sentenceOf = (t: TFunction, state: SelectionLineState, isEveryRowSelectable: boolean) => {
    switch (state.rule) {
        case 'allSelected':
            return t(isEveryRowSelectable ? 'label.selection.allSelected' : 'label.selection.allReplaceableSelected', {count: state.count});
        case 'otherPages':
            return t(state.count === 1 ? 'label.selection.otherPagesOne' : 'label.selection.otherPages', {count: state.count});
        case 'someOnOtherPages':
            return t(state.other === 1 ? 'label.selection.someOnOtherPagesOne' : 'label.selection.someOnOtherPages', {count: state.count, other: state.other});
        case 'pageSelected':
            return t(state.count === 1 ? 'label.selection.pageSelectedOne' : 'label.selection.pageSelected', {count: state.count});
        default: {
            const unknownState: never = state;
            return unknownState;
        }
    }
};

/**
 * The line between the Replace button and the table, Gmail style: it says which rows the selection holds
 * beyond this page, and offers to select every result or to clear the selection. A polite status region,
 * kept in the page while empty, so a screen reader reads each change.
 */
export const SelectionLine = ({state, selectable, isEveryRowSelectable, onSelectAll, onClear}: SelectionLineProps) => {
    const {t} = useTranslation('search-and-replace');
    const canSelectAll = state !== null && state.rule !== 'allSelected';
    const canClear = state !== null && state.rule !== 'pageSelected';

    return (
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- existing finding, kept when the module moved to oxlint
        <div role="status" className={state ? styles.selectionLine : styles.empty} data-snr-role="selection-line">
            {state && (
                <>
                    <Typography variant="body" component="span" data-snr-role="selection-sentence">
                        {sentenceOf(t, state, isEveryRowSelectable)}
                    </Typography>
                    {canSelectAll && (
                        <Typography component="button" type="button" variant="body" weight="bold" className={styles.link} data-snr-role="select-every-result" onClick={onSelectAll}>
                            {t(isEveryRowSelectable ? 'label.selection.selectAll' : 'label.selection.selectAllReplaceable', {count: selectable})}
                        </Typography>
                    )}
                    {canSelectAll && canClear && <span aria-hidden="true">·</span>}
                    {canClear && (
                        <Typography component="button" type="button" variant="body" weight="bold" className={styles.link} data-snr-role="clear-selection" onClick={onClear}>
                            {t('label.selection.clear')}
                        </Typography>
                    )}
                </>
            )}
        </div>
    );
};
