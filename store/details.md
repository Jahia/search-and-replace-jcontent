## Use cases

- Find a term across a site subtree.
- Filter the results by content type and by date range.
- Preview and apply a replacement on selected nodes and properties.
- Work on a multilingual site by choosing the target language.

The search and the replacement run in the `default` (edit) JCR workspace. They do not run against
`live`.

## The screen

The module adds a screen to jContent. It holds:

- a language dropdown, based on the active languages of the site;
- a content-type dropdown, based on the editorial types and on the current results;
- date filters, with a start and an end for the creation and for the modification;
- a result table;
- a replace dialog, with a preview and the selection of the properties.

Each row of the result table shows:

- the full path of the content;
- a link to its parent container, a page or a content folder;
- the match counters, as `replaceable / total`;
- an expandable preview of the matching properties.

The labels of the screen exist in English and in French.

## Search

### Scope and language

- The search covers the descendants of `/sites/{siteKey}`.
- You select the language in the screen. The search reads the translation node of that language,
  named `j:translation_` followed by the language code.

### Matching

- Matching ignores case.
- Matching tolerates accents and diacritics.
- The text is normalized with its HTML in mind, so rich text content is searchable.
- The properties scanned are the `STRING` properties, single or multi-valued.

### Filters

| Filter | Meaning |
| --- | --- |
| `nodeType` | The content type |
| `createdAfter`, `createdBefore` | The creation date range |
| `modifiedAfter`, `modifiedBefore` | The modification date range |
| `properties` | An optional list of property names to search in |

A date filter accepts these formats:

- `yyyy-MM-dd`
- `dd/MM/yyyy`
- `dd-MM-yyyy`
- `MM/dd/yyyy`
- an ISO datetime format

A start date means the start of that day, and an end date the end of that day.

### Number of results

The search goes through the full-text index. It returns at most `limit` rows after `offset` rows.
The default limit is 200 and the maximum is 1000. The field `truncated` tells that more results
exist. The screen asks for 200 rows and says so when the result is truncated.

### Deep search

The box **Also find parts of words** sets the option `deepSearch`. When the index finds nothing, the
search then scans every node of the site. It finds parts of words. It is slow on a large site, so it
runs only on request.

### Replaceable matches

A match is replaceable when it is a text field and the replacement would change it. Another match
carries a reason in `notReplaceableReason`:

| Reason | Meaning |
| --- | --- |
| `NOT_A_TEXT_FIELD` | A system property, a link or a list value |
| `DIFFERENT_SPELLING` | The term is only inside markup, has other accents ("cafe" for "Café"), or is split by formatting |

The screen shows these matches apart and muted, with the reason, below the replaceable ones. An item
with nothing replaceable is greyed out and cannot be selected. The replace dialog lists these
matches under **Not updated**, without a checkbox.

## Replace

### Modes

| Mode | Meaning |
| --- | --- |
| `EXACT_MATCH` | The term as typed |
| `CASE_INSENSITIVE` | The term, whatever its case |
| `REGEX` | A regular expression |

A regular expression runs for at most 2 seconds per value. Past that time, the node is reported as
failed.

### Scope of a replacement

A replacement covers each selected node and its content down to the next page, main resource
(`jmix:mainResource`) or folder.

- Selecting a page changes its title and the content of its areas, never its sub-pages.
- A folder covers only its own properties. Each item in the folder is its own result.
- A row of the search results lists exactly what this scope covers.

### Which fields change

Only text fields change: the non-protected `string` properties edited as small text, text area or
rich text, without a choicelist, outside the system namespaces. `jcr:title` and `jcr:description`
are the exceptions and can change.

These are never changed, and the search shows such matches as read-only:

- URLs (`j:url`);
- tags;
- segment definitions (`wem:*`);
- node names;
- choicelist keys.

`propertiesToReplace` limits the change to the named properties. The screen always sends the list
that the user ticked. `null` means every text field.

### Rich text

Only the text between the tags is replaced. The attributes (`href`, `src`, `title`), the comments,
`script` and `style` stay as they are. The replacement is written as text: `&`, `<` and `>` are
escaped.

### Language

Internationalized fields are read and written in the selected language only.

### Saves and failures

- There is one save per node.
- A node that fails, because of a missing right, a lock or a regular expression timeout, is reported
  in `failedNodes` with its path. Its partial changes are discarded, and the other nodes are kept.
- The nodes with nothing to replace are listed in `unchangedNodes`.
- A call takes at most 200 nodes.
- Each replacement writes one audit line to the log at the INFO level, with the user, the site, the
  language and the counts.

## Security

- **Permission.** Every operation that takes a site key requires the `searchAndReplace` permission
  on the site node. A missing site and a missing permission both answer `Permission denied`.
- **Session of the caller.** Every operation runs with the session of the calling user, in the
  `default` workspace and in the selected language. The search returns only the nodes that the user
  can read. A replacement fails on any node that the user may not change, because of an ACL, a
  per-language write right or a lock. Each such node is reported in `failedNodes`.
- **Site boundary.** A replacement is bounded to the path of the requested site,
  `/sites/{siteKey}/`, and to the scope and the text fields described in [Replace](#replace).
- **Input validation.** The site key, the language, the node type, the property names and the
  regular expression are validated. An argument error, such as an invalid site key, too many nodes
  or an invalid regular expression, is returned with its message.
- **Sanitized HTML.** The HTML shown in the previews and in the results is sanitized: scriptable
  elements and unsafe attributes are removed.

## Limits and performance

| Limit | Value |
| --- | --- |
| Rows per search (`limit`) | 200 by default, 1000 at most |
| Nodes per replacement and per preview | 200 |
| Time of a regular expression on one value | 2 seconds |
| Candidates scanned (`MAX_SCAN_CANDIDATES`) | 250000 |
| Length of the search term (`MAX_SEARCH_TERM_LENGTH`) | 512 |
| Properties in a filter (`MAX_FILTER_PROPERTIES`) | 500 |

- The search runs the indexed full-text query. The traversal of every node of the site runs only
  with `deepSearch`, and only when the index found nothing.
- Each result reads its node, its translation node and its content down to the next page, main
  resource or folder. Sub-pages are not walked again under their parent.
- The results are deduplicated per resolved content node.
- The replace dialog reuses the rows of the search instead of searching again.

## Troubleshooting

### `Field 'searchAndReplace' in type 'Mutation' is undefined`

The deployed bundle does not match the current code, or the extension is not loaded. Check the
state of the module, and restart or redeploy it if needed.

### No result for a known rich text keyword

- Check that the selected language is the language of the translated content.
- Check the keyword with its accents. Matching tolerates accents, but the language still matters.

### A replacement fails on a protected or read-only property

Protected properties are excluded from the replacement on purpose.
