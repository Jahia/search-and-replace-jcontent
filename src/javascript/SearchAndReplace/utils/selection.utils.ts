import type {ResultRow} from '../SearchAndReplace.types.ts';

/** What the selection line above the results says. Only the rows that can be replaced count. */
export type SelectionLineState =
    | {rule: 'allSelected'; count: number}
    | {rule: 'otherPages'; count: number}
    | {rule: 'someOnOtherPages'; count: number; other: number}
    | {rule: 'pageSelected'; count: number};

export interface SelectionCounts {
    /** Rows that can be replaced, on every page */
    readonly selectable: number;
    /** Rows selected, on every page */
    readonly selected: number;
    /** Rows of this page that can be replaced */
    readonly pageSelectable: number;
    /** Rows of this page selected */
    readonly pageSelected: number;
    /** Every result fits on one page */
    readonly isOnePage: boolean;
}

/** The first rule that matches wins; null means no line. */
export const selectionLineOf = ({selectable, selected, pageSelectable, pageSelected, isOnePage}: SelectionCounts): SelectionLineState | null => {
    const other = selected - pageSelected;
    if (selected === 0 || isOnePage) {
        return null;
    }

    if (selected === selectable) {
        return {rule: 'allSelected', count: selectable};
    }

    if (other > 0) {
        return pageSelected === 0 ? {rule: 'otherPages', count: other} : {rule: 'someOnOtherPages', count: selected, other};
    }

    return pageSelected === pageSelectable ? {rule: 'pageSelected', count: pageSelected} : null;
};

/** The counts of the line, from the rows of every page, the rows of this page and the selected ids. */
export const selectionCountsOf = (rows: ResultRow[], pageRows: ResultRow[], selection: ReadonlySet<string>, isOnePage: boolean): SelectionCounts => {
    const countOf = (list: ResultRow[]) => {
        const selectableRows = list.filter(row => row.replaceable);
        return {selectable: selectableRows.length, selected: selectableRows.filter(row => selection.has(row.id)).length};
    };

    const all = countOf(rows);
    const page = countOf(pageRows);
    return {selectable: all.selectable, selected: all.selected, pageSelectable: page.selectable, pageSelected: page.selected, isOnePage};
};
