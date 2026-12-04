import {registerRoutes} from './AdminPanel/AdminPanel.routes.tsx';
import {registerRowActions} from './SearchAndReplace/rowActions/RowActions.register.tsx';
import {jahiaGlobals} from './jahiaGlobals.ts';

export default function () {
    jahiaGlobals().i18n.loadNamespaces('search-and-replace');

    try {
        registerRoutes();
    } catch (error) {
        // Keep callback failures from impacting other module registrations.
        console.error('Failed to register Search and Replace admin route', error);
    }

    try {
        registerRowActions();
    } catch (error) {
        console.error('Failed to register the Search and Replace row actions', error);
    }
}
