import {useSelector} from 'react-redux';
import {useTranslation} from 'react-i18next';
import type {WatchQueryOptions} from '@apollo/client';
import {useNodeChecks} from '@jahia/data-helper';
import {Loader, Typography} from '@jahia/moonstone';
import {SearchAndReplace} from '../SearchAndReplace/index.ts';

export const SEARCH_AND_REPLACE_PERMISSION = 'searchAndReplace';

interface AdminPanelProps {
    readonly match?: {params?: {siteKey?: string}};
}

/**
 * Renders the tool only for a user holding the searchAndReplace permission on a site where the
 * module is enabled. The server checks the same permission on every field; this gate only spares
 * the user a screen whose calls would be refused.
 */
export const AdminPanel = ({match}: AdminPanelProps) => {
    const {t} = useTranslation('search-and-replace');
    const currentSite = useSelector((state: {site?: string}) => state.site);
    // The language of jContent's language switcher, from the URL /jcontent/<site>/<language>/...
    const editedLanguage = useSelector((state: {language?: string}) => state.language) || '';
    const siteKey = match?.params?.siteKey || currentSite || window.contextJsParameters?.siteKey || '';
    // The hook passes skip to useQuery, though its type names WatchQueryOptions
    const queryOptions = {skip: !siteKey} as unknown as WatchQueryOptions;
    const {checksResult, loading} = useNodeChecks(
        {path: `/sites/${siteKey}`},
        {
            requiredPermission: [SEARCH_AND_REPLACE_PERMISSION],
            requireModuleInstalledOnSite: ['search-and-replace']
        },
        queryOptions
    );

    if (loading) {
        return <Loader size="big"/>;
    }

    if (!checksResult) {
        return <Typography variant="body">{t('label.noPermission')}</Typography>;
    }

    return <SearchAndReplace key={siteKey} siteKey={siteKey} editedLanguage={editedLanguage}/>;
};

export default AdminPanel;
