/**
 * The members of jContent's federated module `@jahia/jcontent` that the module imports. The Vite
 * federation plugin maps the import to `window.appShell.remotes.jcontent`; no package installs it.
 */
declare module '@jahia/jcontent' {
    import type {ComponentType} from 'react';
    import type {DocumentNode} from 'graphql';
    import type {DisplayActionProps} from '@jahia/ui-extender';

    /** The renderer of an action as an icon button, with no label */
    export const ButtonRendererNoLabel: DisplayActionProps['render'];

    /** The node that ContentSidePanel shows: the fields of ContentSidePanelNodeFragment */
    export interface ContentSidePanelNode {
        uuid: string;
        path: string;
        name: string;
        [field: string]: unknown;
    }

    /** The side panel of jContent. It shows when `state.jcontent.sidePanelSelection` holds a path. */
    export const ContentSidePanel: ComponentType<{node?: ContentSidePanelNode | null}> | undefined;
    export const ContentSidePanelNodeFragment: DocumentNode | undefined;
    /** A redux thunk, which jContent's store runs */
    export type SidePanelThunk = (dispatch: (action: unknown) => unknown, getState: () => unknown) => void;
    /** A path opens the side panel, null closes it */
    export const cmSetSidePanelSelection: ((path: string | null) => SidePanelThunk) | undefined;
}
