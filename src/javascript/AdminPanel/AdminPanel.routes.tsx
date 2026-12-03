import {registry} from '@jahia/ui-extender';
import {AdminPanel} from './AdminPanel.tsx';
import {Suspense} from 'react';
import {Loader} from '@jahia/moonstone';
import {jahiaGlobals} from '../jahiaGlobals.ts';

// The apps target of jContent's Additional accordion
const JCONTENT_APPS_TARGET = 'jcontent';
const ADMIN_ROUTE_TYPE = 'adminRoute';
const ADMIN_ROUTE_KEY = 'SearchAndReplaceAction';
const MODULE_KEY = 'search-and-replace';

export const registerRoutes = () => {
    const existingRoute = registry.get(ADMIN_ROUTE_TYPE, ADMIN_ROUTE_KEY);
    if (existingRoute) {
        return;
    }

    registry.add(ADMIN_ROUTE_TYPE, ADMIN_ROUTE_KEY, {
        targets: [JCONTENT_APPS_TARGET],
        icon: jahiaGlobals().moonstone.toIconComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="9" r="5"></circle><line x1="13" y1="13" x2="18" y2="18"></line><path d="M15 5h4v4"></path><path d="M19 9c0-2.2-1.8-4-4-4"></path><path d="M9 19H5v-4"></path><path d="M5 15c0 2.2 1.8 4 4 4"></path></svg>'), label: 'search-and-replace:label.menu',
        isSelectable: true,
        requireModuleInstalledOnSite: MODULE_KEY,
        requiredPermission: 'searchAndReplace',
        render: () => <Suspense fallback={<Loader size="big"/>}><AdminPanel/></Suspense>
    });
};
