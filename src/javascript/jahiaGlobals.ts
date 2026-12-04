import type {ComponentType} from 'react';
import type {registry} from '@jahia/ui-extender';

/** The members of the app shell's `window.jahia` that the module reads */
interface JahiaGlobals {
    i18n: {
        loadNamespaces: (namespace: string) => unknown;
    };
    uiExtender: {
        registry: typeof registry;
    };
    moonstone: {
        toIconComponent: (svg: string) => ComponentType;
    };
}

/** `window.jahia` as the app shell fills it: @jahia/ui-extender types only its `ui` member */
export const jahiaGlobals = () => window.jahia as unknown as JahiaGlobals;
