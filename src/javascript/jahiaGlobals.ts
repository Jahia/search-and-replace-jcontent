import type {ComponentType} from 'react';

interface JahiaGlobals {
    i18n: {
        loadNamespaces: (namespace: string) => unknown;
    };
    moonstone: {
        toIconComponent: (svg: string) => ComponentType;
    };
}

/** `window.jahia` as the app shell fills it: @jahia/ui-extender types only its `ui` member */
export const jahiaGlobals = () => window.jahia as unknown as JahiaGlobals;
