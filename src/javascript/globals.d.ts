/// <reference types="vite/client" />

interface Window {
    contextJsParameters?: {
        /** `""` when Jahia runs at the web root, never a trailing slash. */
        contextPath?: string;
        siteKey?: string;
        [key: string]: unknown;
    };
}
