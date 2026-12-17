import type {ComponentType} from 'react';
import {registry} from '@jahia/ui-extender';
import {MoreVert, OpenInNew, Visibility} from '@jahia/moonstone';

export const ROW_ACTIONS_MENU = 'searchAndReplaceRowActionsMenu';
const ROW_ACTIONS_TARGET = 'searchAndReplaceRowActions';

export interface RowActionsContext {
    readonly parentLink: string;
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

// The menuAction, edit and editPage actions of jContent register at jahiaApp-init:1, before the callback of this module
export const registerRowActions = () => {
    if (registry.get('action', ROW_ACTIONS_MENU)) {
        return;
    }

    const menuAction = withoutTargets('menuAction');
    if (!menuAction) {
        console.warn('Search and Replace: jContent has no "menuAction" action, so the result rows get no menu');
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
        } else {
            console.warn(`Search and Replace: jContent has no "${jcontentKey}" action, so the menu of the result rows lacks it`);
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
