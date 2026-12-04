import type {ComponentType} from 'react';
import {registry} from '@jahia/ui-extender';
import {MoreVert, OpenInNew, Visibility} from '@jahia/moonstone';

/** The menu of the three dots at the end of a result row */
export const ROW_ACTIONS_MENU = 'searchAndReplaceRowActionsMenu';
const ROW_ACTIONS_TARGET = 'searchAndReplaceRowActions';

/** What a result row passes to its menu, on top of the `path` jContent's edit actions read */
export interface RowActionsContext {
    /** The jContent screen of the parent page or content folder, or an empty string */
    readonly parentLink: string;
    /** Opens the item in jContent's side panel; undefined when jContent does not export the panel */
    readonly openSidePanel?: () => void;
}

interface RowActionProps extends Partial<RowActionsContext> {
    readonly render: ComponentType<Record<string, unknown>>;
    readonly [prop: string]: unknown;
}

const OpenParentAction = ({render: Render, parentLink, ...props}: RowActionProps) => (
    <Render
        {...props}
        isVisible={Boolean(parentLink)}
        // A new tab: the search and its results stay in this one
        onClick={() => window.open(parentLink, '_blank', 'noopener')}
    />
);

const OpenInSidePanelAction = ({render: Render, openSidePanel, ...props}: RowActionProps) => (
    <Render {...props} isVisible={Boolean(openSidePanel)} onClick={() => openSidePanel?.()}/>
);

// What the registry adds to a stored action
const STORED_FIELDS = new Set(['targets', 'type', 'key']);

/**
 * A registered action of jContent without its targets: composing it as is would concatenate the
 * targets, and put the copy in the menus of jContent too.
 */
const withoutTargets = (actionKey: string) => {
    const action = registry.get('action', actionKey);
    return action ? Object.fromEntries(Object.entries(action).filter(([field]) => !STORED_FIELDS.has(field))) : null;
};

/**
 * Registers the menu of a result row and its three actions: edit in Content Editor, open the parent
 * in jContent, open in jContent's side panel. The menu and Edit are jContent's own, registered at
 * `jahiaApp-init:1`, before this module's callback; without jContent, nothing is registered and the
 * column stays empty.
 */
export const registerRowActions = () => {
    const menuAction = withoutTargets('menuAction');
    if (!menuAction || registry.get('action', ROW_ACTIONS_MENU)) {
        return;
    }

    registry.add('action', ROW_ACTIONS_MENU, menuAction, {
        buttonIcon: <MoreVert/>,
        buttonLabel: 'search-and-replace:label.rowActions.menu',
        menuTarget: ROW_ACTIONS_TARGET,
        menuItemProps: {isShowIcons: true}
    });

    // The edit of a page and of another item are two actions of jContent; one of them shows for a row
    [['edit', 'searchAndReplaceEdit'], ['editPage', 'searchAndReplaceEditPage']].forEach(([jcontentKey, key]) => {
        const editAction = withoutTargets(jcontentKey);
        if (editAction) {
            registry.add('action', key, editAction, {targets: [`${ROW_ACTIONS_TARGET}:1`]});
        }
    });

    registry.add('action', 'searchAndReplaceOpenParent', {
        buttonIcon: <OpenInNew/>,
        buttonLabel: 'search-and-replace:label.rowActions.openParent',
        targets: [`${ROW_ACTIONS_TARGET}:2`],
        component: OpenParentAction
    });

    registry.add('action', 'searchAndReplaceOpenInSidePanel', {
        buttonIcon: <Visibility/>,
        buttonLabel: 'search-and-replace:label.rowActions.openInSidePanel',
        targets: [`${ROW_ACTIONS_TARGET}:3`],
        component: OpenInSidePanelAction
    });
};
