## Overview

The module adds the field `searchAndReplace` on `Query`, for the read-only operations, and on
`Mutation`, for the write. Reads and writes are separate: `replaceInNodes` exists on `Mutation`
only.

Every operation that takes a site key requires the `searchAndReplace` permission on the site node,
and runs with the session of the calling user.

## Query operations

| Operation | Arguments |
| --- | --- |
| `searchNodes` | `termToSearch`, `siteKey`, `language`, `filters`, `limit`, `offset`, `deepSearch` |
| `nodeTypes` | `siteKey` |
| `nodeTypeProperties` | `nodeType` |
| `previewReplace` | `siteKey`, `nodeUuids`, `termToReplace`, `replacementTerm`, `language`, `propertiesToReplace`, `searchMode` |

`previewReplace` returns, for each node, every property that `replaceInNodes` would change, and
writes nothing. A node that cannot be read gets an `error` instead of failing the call. The replace
dialog of the screen shows this preview.

## Mutation operations

| Operation | Arguments |
| --- | --- |
| `replaceInNodes` | `siteKey`, `nodeUuids`, `termToReplace`, `replacementTerm`, `language`, `propertiesToReplace`, `searchMode` |

## Input and enums

The input type of the filters is `InputSearchAndReplaceSearchFiltersInput`. Its fields are:

- `nodeType`
- `createdBefore`
- `createdAfter`
- `modifiedBefore`
- `modifiedAfter`
- `properties`

> [!NOTE]
> Use the generated name `InputSearchAndReplaceSearchFiltersInput` in a GraphQL query. Another name
> gives a query validation error on the input type.

The enum `SearchAndReplaceSearchMode` has three values:

- `EXACT_MATCH`
- `CASE_INSENSITIVE`
- `REGEX`

## Example: search

```graphql
query SearchNodesQuery(
  $termToSearch: String!
  $siteKey: String!
  $language: String!
  $filters: InputSearchAndReplaceSearchFiltersInput
) {
  searchAndReplace {
    searchNodes(
      termToSearch: $termToSearch
      siteKey: $siteKey
      language: $language
      filters: $filters
    ) {
      totalCount
      truncated
      nodes {
        uuid
        path
        displayName
        nodeType
        created
        lastModified
        parentContainerPath
        matchingProperties {
          name
          label
          value
          replaceable
        }
      }
    }
  }
}
```

## Example: replace

```graphql
mutation ReplaceInNodesMutation(
  $siteKey: String!
  $nodeUuids: [String!]!
  $termToReplace: String!
  $replacementTerm: String!
  $language: String!
  $propertiesToReplace: [String!]
  $searchMode: SearchAndReplaceSearchMode
) {
  searchAndReplace {
    replaceInNodes(
      siteKey: $siteKey
      nodeUuids: $nodeUuids
      termToReplace: $termToReplace
      replacementTerm: $replacementTerm
      language: $language
      propertiesToReplace: $propertiesToReplace
      searchMode: $searchMode
    ) {
      successfulNodes
      failedNodes
      totalPropertiesUpdated
      errors {
        nodeUuid
        nodePath
        message
      }
    }
  }
}
```
