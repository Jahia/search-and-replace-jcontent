import {useEffect, useRef, useState} from 'react';
import type {KeyboardEvent, MutableRefObject} from 'react';
import {useTranslation} from 'react-i18next';
import {Checkbox, ChevronDown, Menu, MenuItem, ViewColumn} from '@jahia/moonstone';
import {Button} from '../../vendor/moonstone/Button.tsx';
import styles from './ColumnChooser.module.scss';
import {ALWAYS_SHOWN_COLUMNS, COLUMN_LABEL_KEYS, RESULT_COLUMNS} from '../utils/columns.utils.ts';
import type {ResultColumn} from '../utils/columns.utils.ts';

interface ColumnChooserProps {
    readonly shownColumns: ReadonlyArray<ResultColumn>;
    readonly onToggle: (column: ResultColumn) => void;
}

/**
 * The Columns button above the results table, as Moonstone's CustomDropdown draws it, and its Menu: every column
 * with a checkbox, in the order of the table. A click shows or hides the column and leaves the menu open; a click
 * outside or Escape closes it.
 */
export const ColumnChooser = ({shownColumns, onToggle}: ColumnChooserProps) => {
    const {t} = useTranslation('search-and-replace');
    const holder = useRef<HTMLDivElement>(null);
    const button = useRef<HTMLButtonElement>(null);
    const [isOpen, setIsOpen] = useState(false);

    // The focus goes to the first column the editor can hide, so the keyboard reaches the menu, rendered after the button
    useEffect(() => {
        if (isOpen) {
            holder.current?.querySelector<HTMLElement>('[role="menuitemcheckbox"][tabindex="0"]')?.focus();
        }
    }, [isOpen]);

    const close = () => {
        setIsOpen(false);
        button.current?.focus();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
            event.stopPropagation();
            close();
        }
    };

    // Enter or Space on a column toggles it, as a checkbox: a MenuItem of Moonstone answers only the click
    const handleItemKeyDown = (event: KeyboardEvent, column: ResultColumn) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onToggle(column);
        }
    };

    // Menu passes these to its element, though its type does not list them: a spread of a variable has no excess check
    const menuAttributes = {role: 'menu', 'aria-label': t('label.columns'), 'data-snr-role': 'column-menu', onKeyDown: handleKeyDown};

    return (
        <div ref={holder} className={styles.columnChooser}>
            <Button
                ref={button}
                variant="ghost"
                label={t('label.columns')}
                icon={<ViewColumn/>}
                iconEnd={<ChevronDown/>}
                aria-haspopup="menu"
                aria-expanded={isOpen}
                data-snr-role="column-chooser"
                onClick={() => setIsOpen(open => !open)}
            />
            {isOpen && (
                <Menu
                    {...menuAttributes}
                    isDisplayed
                    // A ref, as the type asks: Moonstone reads its current element
                    anchorEl={button as MutableRefObject<HTMLElement>}
                    anchorElOrigin={{vertical: 'bottom', horizontal: 'right'}}
                    transformElOrigin={{vertical: 'top', horizontal: 'right'}}
                    hasSearch={false}
                    onClose={close}
                >
                    {RESULT_COLUMNS.map(column => {
                        const isShown = shownColumns.includes(column);
                        const isAlwaysShown = ALWAYS_SHOWN_COLUMNS.includes(column);
                        return (
                            <MenuItem
                                key={column}
                                role="menuitemcheckbox"
                                aria-checked={isShown}
                                label={t(COLUMN_LABEL_KEYS[column])}
                                description={isAlwaysShown ? t('label.columnAlwaysShown') : undefined}
                                // Moonstone's Checkbox, blue when checked; the menu item takes the click and the focus
                                iconStart={<Checkbox checked={isShown} isDisabled={isAlwaysShown} tabIndex={-1} aria-hidden="true" onChange={() => undefined}/>}
                                isDisabled={isAlwaysShown}
                                data-snr-column={column}
                                onClick={() => onToggle(column)}
                                onKeyDown={isAlwaysShown ? undefined : (event: KeyboardEvent) => handleItemKeyDown(event, column)}
                            />
                        );
                    })}
                </Menu>
            )}
        </div>
    );
};
