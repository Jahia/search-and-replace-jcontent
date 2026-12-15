Search And Replace finds a term in the content of a site and replaces it in the nodes and
properties you select. It is for the editors and the administrators of a Jahia site who must change
a wording, a name or a spelling across many contents, in one language at a time.

The module adds a screen to jContent and extends the GraphQL API of Jahia with the same search,
preview and replacement operations.

## Main features

- Search a term across the whole content of a site, rich text included.
- Matching ignores case and accents.
- Filter the results by content type, by creation date and by modification date.
- Choose the language: the search and the replacement read and write that language only.
- Preview the replacement and tick the properties to change before you apply it.
- Replace by exact match, without case, or with a regular expression.
- Only text fields change. Links, tags, node names and system properties are never changed.
- In rich text, only the text between the tags changes. The markup stays as it is.
- A node that fails is reported with its path, and the other nodes are still saved.

## Good to know

- The search and the replacement run in the `default` (edit) workspace, never in `live`.
- The tool needs the `searchAndReplace` permission on the site. The site administrator holds it.
- The module id is `search-and-replace`, the same as the legacy module
  `org.jahia.modules:search-and-replace`. The two cannot be installed on the same Jahia.

## Requirements

Jahia 8.2.0.0 or later.

The sources are in the repository
[Jahia/search-and-replace-jcontent](https://github.com/Jahia/search-and-replace-jcontent), under the
MIT license: see [LICENSE](https://github.com/Jahia/search-and-replace-jcontent/blob/feat/store-data/LICENSE).
