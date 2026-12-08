import {useCallback, useMemo, useState} from 'react';

/** The columns of the results table that the editor chooses, in their order: every column but the checkbox and the row actions */
export const RESULT_COLUMNS = ['displayName', 'nodeTypeLabel', 'publicationStatus', 'path', 'property', 'internationalized', 'lockStatus', 'workInProgress', 'created', 'lastModified', 'value'] as const;

export type ResultColumn = typeof RESULT_COLUMNS[number];

export const COLUMN_LABEL_KEYS: Record<ResultColumn, string> = {
    displayName: 'label.name',
    property: 'label.property',
    internationalized: 'label.internationalized',
    nodeTypeLabel: 'label.contentType',
    path: 'label.path',
    publicationStatus: 'label.currentStatus',
    lockStatus: 'label.lock',
    workInProgress: 'label.workInProgress',
    created: 'label.created',
    lastModified: 'label.modified',
    value: 'label.match'
};

// A row names its item and shows its match: the editor cannot hide them
export const ALWAYS_SHOWN_COLUMNS: ReadonlyArray<ResultColumn> = ['displayName', 'value'];

const HIDDEN_BY_DEFAULT: ReadonlyArray<ResultColumn> = ['lockStatus', 'workInProgress', 'created', 'lastModified'];

// The browser keeps the choice, for every site and every account that signs in to it, as jContent keeps its view mode
const STORAGE_KEY = 'search-and-replace-columns';

/** The columns the editor showed (true) or hid (false); any other column keeps its default */
type ColumnChoice = Partial<Record<ResultColumn, boolean>>;

const isChoice = (value: unknown): value is ColumnChoice => typeof value === 'object' && value !== null && !Array.isArray(value);

// A stored value that is not a choice, or a browser that refuses the storage, gives the default columns
const readChoice = (): ColumnChoice => {
    try {
        const stored: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
        return isChoice(stored) ? stored : {};
    } catch {
        return {};
    }
};

const writeChoice = (choice: ColumnChoice) => {
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(choice));
    } catch {
        // A browser that refuses the storage keeps the choice until the page reloads
    }
};

const isShown = (choice: ColumnChoice, column: ResultColumn) => {
    if (ALWAYS_SHOWN_COLUMNS.includes(column)) {
        return true;
    }

    const chosen = choice[column];
    return typeof chosen === 'boolean' ? chosen : !HIDDEN_BY_DEFAULT.includes(column);
};

export const shownColumnsOf = (choice: ColumnChoice): ResultColumn[] => RESULT_COLUMNS.filter(column => isShown(choice, column));

/** The columns the table shows, and a toggle that the browser remembers, across searches and reloads */
export const useShownColumns = () => {
    const [choice, setChoice] = useState<ColumnChoice>(readChoice);
    const shownColumns = useMemo(() => shownColumnsOf(choice), [choice]);

    const toggleColumn = useCallback((column: ResultColumn) => {
        if (ALWAYS_SHOWN_COLUMNS.includes(column)) {
            return;
        }

        setChoice(previous => {
            const next = {...previous, [column]: !isShown(previous, column)};
            writeChoice(next);
            return next;
        });
    }, []);

    return {shownColumns, toggleColumn};
};
