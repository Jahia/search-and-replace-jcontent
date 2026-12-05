import gql from 'graphql-tag';

/**
 * Query to search for nodes containing a specific term
 */
export const SEARCH_NODES_QUERY = gql`
    query SearchNodesQuery($termToSearch: String!, $siteKey: String!, $language: String!, $filters: InputSearchAndReplaceSearchFiltersInput, $limit: Int, $deepSearch: Boolean, $matchCase: Boolean) {
        searchAndReplace {
            searchNodes(termToSearch: $termToSearch, siteKey: $siteKey, language: $language, filters: $filters, limit: $limit, deepSearch: $deepSearch, matchCase: $matchCase) {
                totalCount
                truncated
                nodes {
                    uuid
                    path
                    name
                    displayName
                    nodeType
                    nodeTypeLabel
                    created
                    lastModified
                    parentPath
                    parentContainerPath
                    matchingProperties {
                        name
                        value
                        label
                        replaceable
                        notReplaceableReason
                    }
                }
            }
        }
    }
`;

/**
 * Query to get available node types for filtering
 */
export const GET_NODE_TYPES_QUERY = gql`
    query GetNodeTypesQuery($siteKey: String!) {
        searchAndReplace {
            getNodeTypes(siteKey: $siteKey) {
                name
                label
                count
            }
        }
    }
`;

/**
 * Query to get properties for a specific node type
 */
export const GET_NODE_TYPE_PROPERTIES_QUERY = gql`
    query GetNodeTypePropertiesQuery($siteKey: String!, $nodeType: String!) {
        searchAndReplace {
            getNodeTypeProperties(siteKey: $siteKey, nodeType: $nodeType) {
                name
                label
                type
            }
        }
    }
`;

/**
 * Query to retrieve site node types for filters dropdown
 */
export const GET_SITE_NODE_TYPES_QUERY = gql`
    query GetSiteNodeTypesQuery($siteKey: String!, $language: String!) {
        jcr {
            nodeTypes(
                filter: {
                    includeMixins: false
                    siteKey: $siteKey
                    includeTypes: ["jmix:editorialContent"]
                    excludeTypes: ["jmix:studioOnly", "jmix:hiddenType"]
                }
            ) {
                nodes {
                    name
                    displayName(language: $language)
                }
            }
        }
    }
`;

export const GET_SITE_LANGUAGES_QUERY = gql`
    query GetSiteLanguages($workspace: Workspace!, $scope: String!) {
        jcr(workspace: $workspace) {
            nodeByPath(path: $scope) {
                uuid
                workspace
                languages: property(name: "j:languages") {
                    values
                }
            }
        }
    }
`;

/**
 * Mutation to replace text in the selected properties, each named with its item
 */
export const REPLACE_IN_NODES_MUTATION = gql`
    mutation ReplaceInNodesMutation(
        $siteKey: String!
        $properties: [InputSearchAndReplacePropertyRef!]!
        $termToReplace: String!
        $replacementTerm: String!
        $language: String!
        $searchMode: SearchAndReplaceSearchMode
    ) {
        searchAndReplace {
            replaceInNodes(
                siteKey: $siteKey
                properties: $properties
                termToReplace: $termToReplace
                replacementTerm: $replacementTerm
                language: $language
                searchMode: $searchMode
            ) {
                successfulNodes
                unchangedNodes
                failedNodes
                totalPropertiesUpdated
                errors {
                    nodeUuid
                    message
                    nodePath
                }
            }
        }
    }
`;

/**
 * Query to preview, without writing, what replaceInNodes would change in the selected properties
 */
export const PREVIEW_REPLACE_QUERY = gql`
    query PreviewReplaceQuery(
        $siteKey: String!
        $properties: [InputSearchAndReplacePropertyRef!]!
        $termToReplace: String!
        $replacementTerm: String!
        $language: String!
        $searchMode: SearchAndReplaceSearchMode
    ) {
        searchAndReplace {
            previewReplace(
                siteKey: $siteKey
                properties: $properties
                termToReplace: $termToReplace
                replacementTerm: $replacementTerm
                language: $language
                searchMode: $searchMode
            ) {
                nodeUuid
                nodePath
                error
                propertyPreviews {
                    name
                    currentValue
                    newValue
                    label
                    occurrences
                }
            }
        }
    }
`;

/**
 * Query to sum up what replaceInNodes would change in all the selected properties, on every page of the preview
 */
export const PREVIEW_REPLACE_SUMMARY_QUERY = gql`
    query PreviewReplaceSummaryQuery(
        $siteKey: String!
        $properties: [InputSearchAndReplacePropertyRef!]!
        $termToReplace: String!
        $replacementTerm: String!
        $language: String!
        $searchMode: SearchAndReplaceSearchMode
    ) {
        searchAndReplace {
            previewReplaceSummary(
                siteKey: $siteKey
                properties: $properties
                termToReplace: $termToReplace
                replacementTerm: $replacementTerm
                language: $language
                searchMode: $searchMode
            ) {
                occurrences
                properties
                items
            }
        }
    }
`;
