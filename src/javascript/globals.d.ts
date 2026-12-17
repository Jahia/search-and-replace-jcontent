/// <reference types="vite/client" />

/* eslint-disable no-var -- a global that globalThis exposes must be declared with var */
/** jContent sets this object on every app shell page, in ContentPickerApi.jsx. Jahia does not document it. */
declare var CE_API: {
    /** Opens the picker dialog of jContent. The picker calls setValue only when lang is set. */
    openPicker?: (options: {
        type: string;
        site: string;
        lang: string;
        setValue: (nodes: Array<{uuid: string; path: string; name?: string; displayName?: string | null}>) => void;
    }) => void;
} | undefined;
/* eslint-enable no-var */

interface Window {
    contextJsParameters?: {
        /** `""` when Jahia runs at the web root, never a trailing slash. */
        contextPath?: string;
        siteKey?: string;
        [key: string]: unknown;
    };
}
