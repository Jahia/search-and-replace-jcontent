import gql from 'graphql-tag';

export const SEARCH_NODES_QUERY = gql`
    query SearchNodesQuery($termToSearch: String!, $siteKey: String!, $language: String!, $filters: InputSearchAndReplaceSearchFiltersInput, $limit: Int, $matchCase: Boolean, $wordMatch: SearchAndReplaceWordMatch) {
        searchAndReplace {
            searchNodes(termToSearch: $termToSearch, siteKey: $siteKey, language: $language, filters: $filters, limit: $limit, matchCase: $matchCase, wordMatch: $wordMatch) {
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
                    publicationStatus
                    publicationStatusUser
                    publicationStatusDate
                    lockStatus
                    lockKind
                    lockOwners
                    workInProgress
                    workInProgressLanguages
                    parentContainerPath
                    matchingProperties {
                        name
                        value
                        label
                        replaceable
                        notReplaceableReason
                        insideWord
                        sharedByAllLanguages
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
            nodeTypeProperties(siteKey: $siteKey, nodeType: $nodeType) {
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

export const REPLACE_IN_NODES_MUTATION = gql`
    mutation ReplaceInNodesMutation(
        $siteKey: String!
        $properties: [InputSearchAndReplacePropertyRef!]!
        $termToReplace: String!
        $replacementTerm: String!
        $language: String!
        $searchMode: SearchAndReplaceSearchMode
        $wordMatch: SearchAndReplaceWordMatch
        $replacementCase: SearchAndReplaceReplacementCase
    ) {
        searchAndReplace {
            replaceInNodes(
                siteKey: $siteKey
                properties: $properties
                termToReplace: $termToReplace
                replacementTerm: $replacementTerm
                language: $language
                searchMode: $searchMode
                wordMatch: $wordMatch
                replacementCase: $replacementCase
            ) {
                successfulNodes
                unchangedNodes
                failedNodes
                totalPropertiesUpdated
                errors {
                    nodeUuid
                    message
                    nodePath
                    reason
                    property
                    propertyLabel
                    maxLength
                }
            }
        }
    }
`;

export const PREVIEW_REPLACE_QUERY = gql`
    query PreviewReplaceQuery(
        $siteKey: String!
        $properties: [InputSearchAndReplacePropertyRef!]!
        $termToReplace: String!
        $replacementTerm: String!
        $language: String!
        $searchMode: SearchAndReplaceSearchMode
        $wordMatch: SearchAndReplaceWordMatch
        $replacementCase: SearchAndReplaceReplacementCase
    ) {
        searchAndReplace {
            previewReplace(
                siteKey: $siteKey
                properties: $properties
                termToReplace: $termToReplace
                replacementTerm: $replacementTerm
                language: $language
                searchMode: $searchMode
                wordMatch: $wordMatch
                replacementCase: $replacementCase
            ) {
                nodeUuid
                nodePath
                error
                failure {
                    message
                    reason
                    property
                    propertyLabel
                    maxLength
                }
                propertyPreviews {
                    name
                    currentValue
                    newValue
                    label
                    occurrences
                    sharedByAllLanguages
                    written {
                        start
                        end
                    }
                }
            }
        }
    }
`;

export const PREVIEW_REPLACE_SUMMARY_QUERY = gql`
    query PreviewReplaceSummaryQuery(
        $siteKey: String!
        $properties: [InputSearchAndReplacePropertyRef!]!
        $termToReplace: String!
        $replacementTerm: String!
        $language: String!
        $searchMode: SearchAndReplaceSearchMode
        $wordMatch: SearchAndReplaceWordMatch
        $replacementCase: SearchAndReplaceReplacementCase
    ) {
        searchAndReplace {
            previewReplaceSummary(
                siteKey: $siteKey
                properties: $properties
                termToReplace: $termToReplace
                replacementTerm: $replacementTerm
                language: $language
                searchMode: $searchMode
                wordMatch: $wordMatch
                replacementCase: $replacementCase
            ) {
                occurrences
                properties
                items
                failedItems
            }
        }
    }
`;
