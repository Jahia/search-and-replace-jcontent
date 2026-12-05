/**
 * Builds the URL of the jContent screen that shows the parent page, content folder or media folder of a
 * result, or an empty string when a part is missing or the parent is the site.
 */
export const buildParentLink = (parentContainerPath: string | null | undefined, siteKey: string | undefined, language: string | undefined) => {
    if (!parentContainerPath || !siteKey || !language) {
        return '';
    }

    // The site node, the parent of the home page, has no screen in jContent
    const sitePrefix = `/sites/${siteKey}/`;
    const relativePath = parentContainerPath.startsWith(sitePrefix) ? parentContainerPath.substring(sitePrefix.length).replace(/\/+$/, '') : '';
    if (!relativePath) {
        return '';
    }

    const contextPath = window.contextJsParameters?.contextPath || '';
    const isUnder = (root: string) => relativePath === root || relativePath.startsWith(`${root}/`);
    const section = (isUnder('contents') && 'content-folders') || (isUnder('files') && 'media') || 'pages';

    return `${contextPath}/jahia/jcontent/${siteKey}/${language}/${section}/${relativePath}`;
};
