/**
 * Builds the URL of the jContent screen that shows the parent page or content folder of a result, or
 * an empty string when a part is missing.
 */
export const buildParentLink = (parentContainerPath: string | null | undefined, siteKey: string | undefined, language: string | undefined) => {
    if (!parentContainerPath || !siteKey || !language) {
        return '';
    }

    const contextPath = window.contextJsParameters?.contextPath || '';
    const sitePrefix = `/sites/${siteKey}/`;
    const relativePath = (parentContainerPath.startsWith(sitePrefix) ?
        parentContainerPath.substring(sitePrefix.length) :
        parentContainerPath).replace(/^\/+|\/+$/g, '');
    const section = relativePath === 'contents' || relativePath.startsWith('contents/') ? 'content-folders' : 'pages';
    const suffix = relativePath ? `/${relativePath}` : '';

    return `${contextPath}/jahia/jcontent/${siteKey}/${language}/${section}${suffix}`;
};
