# Search And Replace (Jahia Module)

Repository: [Jahia/search-and-replace-jcontent](https://github.com/Jahia/search-and-replace-jcontent)
(moved from `smonier/search-and-replace` on 2026-10-25). The module id stays `search-and-replace`;
the repository has another name because `Jahia/search-and-replace` holds the legacy module
`org.jahia.modules:search-and-replace`, which has the same module id: the two cannot be installed on
the same Jahia.

Search-and-replace module for Jahia: a jContent app, listed in jContent's Additional accordion, and a
GraphQL API.

It provides:
- A Moonstone-based admin UI integrated in JContent.
- A DX GraphQL API extension for search, preview, and replacement operations.
- Language-aware search/replacement through `j:translation_<lang>` content.
- Matching on the string and reference properties of each item, never on its children, including rich
  text content.

## 1. Module Overview

### Main use cases
- Find a term across a site subtree.
- Filter results by content type, creation date, modification date, path, publication status, lock and work
  in progress.
- Preview and apply replacement on the selected properties: one result row per matching property.
- Work in multilingual sites by choosing the target language.

### Current workspace behavior
- Search and replacement execute in the **`default` (EDIT)** JCR workspace.
- They do not execute against `live`.

## 2. Functional Capabilities

### Search
- Scope: descendants of `/sites/{siteKey}`, or the item at the path of the `path` filter and its
  descendants.
- Language: selected in UI, mapped to translation node `j:translation_<language>`.
- Matching:
  - Case-insensitive matching, unless `matchCase` is set (the "Match case" box under the search
    field, off by default): then "Acme" finds "Acme Corp" but not "ACME CORP".
  - Accent/diacritics tolerant matching.
  - Apostrophe tolerant matching: the straight apostrophe, the typographic ones (’ ‘) and the modifier
    letter apostrophe (ʼ) count as one, so `Durin's` also finds "Durin’s".
  - Whole words by default (`wordMatch` `WHOLE_WORD`, the "Whole word" value of the list beside Match
    case): no letter, digit or underscore may touch a hit, on a side where the term starts or ends with
    one. "dwarve" then finds "a dwarve" and not "Dwarves"; "Durin" still finds "Durin's".
  - Parts of words with `wordMatch` `PART_OF_WORD` (the "Part of a word (slower)" value): "lux" finds
    "luxe", "luxury" and "deluxe".
  - HTML-aware text normalization (richtext content is searchable).
- Property types scanned:
  - `STRING`
  - Multi-valued `STRING[]`
  - `REFERENCE` and `WEAKREFERENCE`, matched on the system name or the title of the item they point to
- Filters:
  - `nodeType`, `nodeTypes`: a result of one of these types is kept. They apply to the result, so an
    i18n match counts for the type of its item. A type that no module registers is refused.
  - `createdAfter`, `createdBefore`
  - `modifiedAfter`, `modifiedBefore`
  - `path`: the item at this path and the items below it. The path must be the site or below it; a
    path outside the site, with a `.` or `..` segment, or with no item the user can read is refused.
  - `publicationStatuses`: a result with one of these statuses in the language of the search is kept,
    as jContent shows them on the left edge of a row in its lists: `NEVER_PUBLISHED`, `UNPUBLISHED`,
    `MARKED_FOR_DELETION`, `PUBLISHED`, `MODIFIED`. An item marked for deletion is `MARKED_FOR_DELETION`,
    published or not. The status is the item's own, without the items below it. An item in another
    state, such as a page that cannot be published for a missing mandatory property, matches none.
    Example: an item published in English and French, then changed in English, is `MODIFIED` in a
    search in English and `PUBLISHED` in a search in French.
  - `lockStatuses`: a result with one of these locks, for the user of the search and in its language, is
    kept: `NOT_LOCKED`, `LOCKED_BY_ME` (the user holds the lock: a replacement refuses the item), `LOCKED`
    (the user cannot edit the item: another user, a publication workflow or a mark for deletion locks it).
    Example: `NOT_LOCKED` with the `publicationStatuses` `PUBLISHED` keeps the published items that a
    replacement can change.
  - `workInProgress`: a result with one of these work in progress states in the language of the search is
    kept, as jContent shows them: `OFF`, `LANGUAGE` (the texts of this language, not the shared
    properties), `ALL_CONTENT`. Example: an item in work in progress in French only is `OFF` in a search
    in English.
  - `properties` (optional property-name whitelist)
- Results: at most `limit` items (default 200, maximum 1000) after
  `offset` items (at most 10,000); `truncated` tells that more exist. Each item lists its own matching properties, one
  match per property; the matching values of a multiple property make one match. Each item has its
  `publicationStatus` in the language of the search, one of the values of the `publicationStatuses`
  filter, or null for an item in no such state, with `publicationStatusUser` and `publicationStatusDate`
  (who set the status and when, null for an item never published or unpublished). It has its `lockStatus` and its `workInProgress`, as these
  filters read them, with `lockKind` (`USER`, `PUBLICATION_WORKFLOW` or `MARKED_FOR_DELETION`),
  `lockOwners` (the users who hold a user lock) and `workInProgressLanguages`. The UI asks for 200
  items and shows one row per matching property, so it can show more rows than items; it says so when
  truncated.
- A match on an item belongs to that item: the content of a page's areas is an item of its own, and so is
  a sub-page. A hidden property, such as `j:fullpath`, is never listed, so the name of a parent adds no
  match to its children.
- The search also lists the places a replacement does not change: the system name of the item (a match
  named `j:nodename`), and a reference or weak reference to an item whose system name or title holds the
  term (a match named after the property, such as `j:node`, whose value is that item's title and path).
  The index holds no text of a referenced item, so the search also returns the items of the scope that
  refer to such an item of the site, after the items the index finds. Example: searching "agence" lists
  `agence-paris` with its system name, and a content reference to it with its `j:node`. The search reads
  the references of at most 1,000 such items, and with a path filter at most 5,000 hits of the site to
  find them; past either bound, `truncated` is true.
- **Whole word** asks the full-text index, then keeps the whole words. The index matches a word by its
  root ("lux" finds "luxe"), so the search checks each hit. The index keeps a word after an elided word
  with a straight apostrophe as one word ("d'agence"), so the search also asks for the term after each
  of the elided words of French, Italian and Catalan, and the `O'` of Irish names. When the index finds
  no item, as for a word it skips ("the") or a term the site does not hold, the search scans every node
  of the site, or of the path of the filter, as Part of a word does.
- **Part of a word** always scans every node of the site, or of the path of the filter when one is set.
  With a content type filter, it reads the items of those types only. It finds parts of words; it is
  slow on large sites.
- Known gap: the index keeps an email address, such as "name@luxe.com", and a code with a digit, such as
  "quoll-1", as one word. Whole word misses "luxe" or "quoll" there when the index finds the term in
  another item.
- A match is **replaceable** when it is a text field and the replacement would change it. Other matches
  carry `notReplaceableReason`: `NOT_A_TEXT_FIELD` (system property, link, list value),
  `DIFFERENT_SPELLING` (only inside markup, with other accents, "cafe" for "Café", with the other
  apostrophe, "Durin’s" for `Durin's`, or split by formatting), `SYSTEM_NAME`, `REFERENCE` or `MISSING_LINK_TARGET` (a rich text with a link or an image
  whose target no longer exists, which a replacement would remove). The UI shows such a row muted, with the reason, and its
  checkbox greyed out: it cannot be selected. Filters, sorting and paging treat it as any other row.
- A match of a **locked item** is not replaceable either: `PUBLICATION_WORKFLOW` (the item waits for
  publication approval), `MARKED_FOR_DELETION`, `LOCKED` (another user locked it) or `LOCKED_BY_ME` (the
  caller locked it). An item is locked when it holds a lock on the item or on its translation in the
  language of the search, as jContent shows it with a lock. The preview and the replacement refuse an item
  that the caller locked with the failure `LOCKED_BY_ME`.
- A replaceable match carries `insideWord` true when the replacement changes a hit inside a longer word,
  such as "dwarve" in "Dwarves". The UI then says "part of a longer word" in the row, which stays
  selectable. It is always false with `WHOLE_WORD`.
- A match carries `sharedByAllLanguages`, true when the property is not translated: it holds one value
  for every language of the item, so a replacement changes it in every language. It is true for the
  system name. The Internationalized column of the UI shows it.

### Replace
- Supports `EXACT_MATCH`, `CASE_INSENSITIVE`, and `REGEX`. The UI sends `EXACT_MATCH` when Match case
  is checked and `CASE_INSENSITIVE` otherwise, so the preview and the replacement keep the case of the
  search. It also sends the `wordMatch` of the search, so a whole-word search never replaces a hit
  inside a longer word.
- `replacementCase` sets the case of the replacement. `AS_TYPED`, the default, writes it as typed.
  `KEEP_ORIGINAL` writes it in the case of each hit, with `CASE_INSENSITIVE` only: in lower case for a hit
  in lower case, in capitals for a hit in capitals, with a capital first letter and the rest as typed
  for a hit with a capital first letter and the rest in lower case, as typed otherwise. Replacing
  "dwarves" with "wood Elves" turns "Dwarves, dwarves, DWARVES and dWARVES" into "Wood Elves, wood elves,
  WOOD ELVES and wood Elves". A replacement that differs from the term only by its case, such as
  "deathless" for "Deathless", is written as typed with either value. The UI sends `KEEP_ORIGINAL` for
  "Keep original case" and `AS_TYPED` for "Strictly apply case".
- **Selected properties only:** the caller names each property with its item (`properties`, pairs of
  `nodeUuid` and `name`), as the search lists them. Nothing else of the item changes, and nothing below
  it: not the content of a page's areas, not a sub-page. Example: a news with "Jahia" in its title and
  its body gives two rows; selecting the body row only leaves the title as it is.
- **One save per item:** an item that fails (missing right, lock, regular expression timeout, text
  made too long, a link of a rich text it would remove or change) is reported in `failedNodes` with its path, its partial changes are discarded, and the other items are
  kept. Each of its `errors` gives a `reason`, such as `VALUE_TOO_LONG`, and for a property at fault its
  `property`, its `propertyLabel` and, for `VALUE_TOO_LONG`, the `maxLength` of the value. The UI writes
  the message from them in its own language; `message` stays in English. A locked item is refused
  before anything is read, even where Jahia would let a translated text through. Items with nothing to replace are listed in `unchangedNodes`. At most 200 items and 2000
  properties per call.
- **Regular expressions** run for at most 2 seconds on one value, and 10 seconds on all the values of
  one call. Past that, each item whose value it still reads gets the error too. Example: a call whose
  first five values each take 2 seconds has no time left for the sixth.
- **Length:** a replacement may at most double a value, or add 10,000 characters to a shorter one. Past
  that the item keeps its text: `previewReplace` gives it an `error`, and `replaceInNodes` lists it in
  `failedNodes`. Example: a 40-character title may become 10,040 characters long at most.
- Each replacement logs one audit line (user, site, language, counts) at INFO.
- **Text fields only:** non-protected `string` properties edited as small text, text area or rich text,
  without a choicelist, outside the system namespaces (`jcr:title` and `jcr:description` excepted).
  URLs (`j:url`), tags, segment definitions (`wem:*`), node names and choicelist keys are never changed,
  even when named; search shows such matches as read-only.
- **Rich text:** only the text between tags is replaced. Attributes (`href`, `src`, `title`, `alt`),
  comments, `script` and `style` are left as they are, and the replacement is written as text (`&`, `<`,
  `>` escaped). A `>` inside a quoted attribute value belongs to its tag, and a comment without its end
  runs to the end of the value, as a browser reads it.
- **Character references:** in rich text, a match never starts or ends inside a character reference, such
  as `&#39;` or `&nbsp;`. Example: in `L&#39;agence a 39 ans`, replacing `39` with `40` gives
  `L&#39;agence a 40 ans`. A term that holds `&`, `<` or `>` still replaces that character, written
  `&amp;`, `&lt;` or `&gt;`.
- **Links and images of a rich text:** Jahia stores a link to a page or an image of the media library as a
  placeholder, such as `##ref:link1##`, and a `j:referenceInField` child of the item that names the
  target. A replacement keeps both as they are. A rich text with a link or an image whose target no longer
  exists is not replaced, since its save would remove the link: `previewReplace` gives the item an `error`
  and `replaceInNodes` lists it in `failedNodes`. A replacement that would change a link, such as a
  regular expression that adds a link to a page, fails for its item. Example: "See our offices", where
  "our offices" links to /sites/luxe/home/offices, with `offices` replaced by `agencies`, gives "See our
  agencies", and the link still opens /sites/luxe/home/offices.
- **Language:** i18n fields are read and written in the selected language only.

### UI
- Listed in jContent's Additional accordion, with the other apps.
- The search field is a Moonstone `SearchInput`: its cross empties the term, the results and the
  selection, and keeps the filters in the bar for the next search.
- Language dropdown at the left of the search field, based on site active languages. It starts on the
  language of jContent's language switcher, and follows the switcher when it changes. A change of
  language applies to the next search, as the options and the filters.
- The Search button sits at the right end of the last line of the search card, the line of the filter
  bar. Enter in the search field also starts the search.
- A filter bar in the search card, below the search options, a copy of the Moonstone
  `CollectionBar` (`src/javascript/vendor/moonstone/`, until a Moonstone release has it). It shows
  before the first search, so a path or a content type can be set first. Content type, path, publication
  status, lock and work in progress are always in the bar, as empty chips until the editor picks a value. Add filter
  offers created date and modified date. A click on a chip changes its filter, its cross clears it, and Clear all clears every
  filter. A value picked in a filter shows on its chip at once; the selectors have a Close button and
  no Apply button. The filters apply to the next search, when the editor clicks Search or presses Enter:
  a change of filter leaves the results and the selection as they are. With a selector open, one click
  on Search closes it and runs the search. While Search can run and the language, the bar or the options
  differ from the ones of the results shown, a line beside the Search button says "Click Search to apply the
  changes". With no results, Clear filters empties the bar and runs the search again.
- Under the search field, the Match case box and the list of "Whole word" (the default) and "Part of a
  word (slower)" apply to the next search too: changing one leaves the results and the selection as they
  are. The results heading names the value of the list and the term, such as `2 results with the
  whole word "lux"` or `5 results containing "lux"`. An empty result names them too. The results shown, their highlight,
  their edit links and the replacement keep the language and the options of the search that found them.
  - Content type: one or more of the editorial types of the site and of the types of the results, with
    a search above a long list.
  - Created and modified dates: a first day, a last day, or both.
  - Path: a typed path, which Enter closes, or a page or content item from the jContent picker, as the
    Path filter of site-history.
  - Publication status: one or more of Never published, Unpublished, Marked for deletion, Published and
    Modified, in the language of the search.
  - Lock: one or more of Not locked, Locked by me and Locked, in the language of the search.
  - Work in progress: one or more of Off, This language and All content, in the language of the search.
- Result table, the Moonstone DataTable as in jContent's tables, one row per matching property:
  - The columns, in this order: name of the item, content type, current status, full path, property,
    internationalized, lock, work in progress, creation date, modification date, and the matching text.
  - A Columns button ("Colonnes"), left of Replace with…, opens the list of the columns, each with a
    checkbox. A click, Enter or Space shows or hides a column, and Escape closes the list. Name and Match
    always stay shown. Lock, Work in progress, Created and Modified are hidden by default. The browser keeps the choice in its
    local storage, under `search-and-replace-columns`, for every site and every account that signs in to
    it. Hiding the column that sorts the table sorts it by name.
  - The Path column shows the end of the path, which names the item, and cuts its start with an
    ellipsis. A path that fits shows whole, from the left edge. The cell scrolls sideways on hover to
    show the start, and its tooltip holds the whole path.
  - Three dots at the end of the row, as in browse-content-types, open a menu of three actions: Edit
    opens the item in Content Editor, in the language of the search; Open parent in jContent opens its
    parent page, content folder or media folder in a new tab, and is absent on the home page; Open in side
    panel shows the item in jContent's side panel (preview, details, history, usages). The panel opens
    below the search card, at the right of the results, and stays in view while the page scrolls the
    results. Its full-screen button hides the cards, and its own button closes it.
  - An eye beside the three dots opens the side panel in one click. It shows on the row under the
    pointer, on the row a keyboard user is in, and on the row that opened the side panel, which is
    highlighted. The other rows of that item stay as they are.
  - Selecting a row selects that property of that item. The selection stays across pages, sorts and
    page sizes, and a new search clears it.
  - The header checkbox ("Select this page") shows the page shown: a tick when every row of the page that
    can be replaced is selected, a dash for some, nothing for none. A click on the tick clears the page;
    otherwise it selects every row of the page that can be replaced. It is disabled on a page with no row
    to replace.
  - A selection line between the Replace with… button and the table, while the results take more than
    one page, says what the selection holds beyond the page shown, Gmail style: "All 84 results on this
    page are selected." with a link "Select the 129 results that can be replaced"; "84 results are
    selected on other pages." or "128 results are selected, 45 of them on other pages." with that link and
    "Clear selection"; "All 129 results that can be replaced are selected." with "Clear selection". Greyed
    rows never count; when every row can be replaced, the line says "Select all 177 results" and "All 177
    results are selected.". The link selects every row that can be replaced, on every page, and keeps the
    page and the sort. A screen reader reads each change of the line.
  - Each column but the matching text sorts from its header. The table starts sorted by name.
  - The matching text on one line, which scrolls on hover. A property the replacement never changes
    shows its reason before the text. The Property column names the system name "System name".
  - The Internationalized column ("Internationalisé") says "yes (i18n)" ("oui (i18n)") for a translated
    property, and "no (shared)" ("non (partagé)") for a property that every language of the item shares,
    such as a field that is not translated or the system name. A replacement of a shared property changes
    it in every language; the tooltip of "no (shared)" says so. Sorted ascending, translated properties
    come first.
  - The left edge of each row shows the publication status of the item in the language of the search,
    as jContent's lists do: a 6 px border in jContent's colour of the status, dark grey for Never
    published, grey for Unpublished, red for Marked for deletion, green for Published and orange for
    Modified. Under the pointer, the border opens on jContent's message, such as "Published by root on
    December 8, 2026 at 10:42 AM" ("Publié par root le 8 décembre 2026 à 10:42"). An item in no such state
    shows no border.
  - The Lock column ("Verrouillage") shows nothing for an item that is not locked, as jContent does, and
    otherwise a grey chip with a lock: "Locked by me" when the editor holds the lock, "Locked" when the
    editor cannot edit the item, red on an item marked for deletion. A row of a locked item cannot be
    selected, and its Match cell says why, such as "you locked the item". Its tooltip names the lock: "Locked by
    snr-editor", "Locked by a publication workflow" or "Locked: marked for deletion".
  - The Work in progress column ("Travail en cours") shows nothing when it is off in the language of the
    search, and otherwise a yellow chip with a wrench, "All content" or "This language", with jContent's
    tooltip, such as "Work in progress: en, fr (excluding non-localized properties)".
  - The Created column ("Créé") shows when the item was created, as Modified shows its last change.
  - Lock sorts in the order of its filter, from Not locked to Locked, Work in progress from Off to All
    content, and Created by date.
  - Property, Internationalized, Content type, Lock, Work in progress, Created and Modified
    are as wide as their headers, with the sort arrow, and their values, such as "replacement", "Marked
    for deletion" or "2026-12-05 13:48". Lock holds "Locked by me" (144 px) or "Verrouillé par moi" (160 px), and
    Work in progress its header (168 px). Name, Path and Match share the rest of the width, in proportion
    to their minimums: 168 px for Name, about 20 characters, 260 px for Match, and 280 px for Path.
  - When the shown columns need more width than the card has, the table scrolls sideways, its header with
    its rows, and the page does not. The default columns need about 1560 px (1575 px in French), and
    Created and Modified add 280 px. The table then fits in the part of the page in view, with its header
    and its scrollbar, and the eye and the three dots stay at its right edge. Example: in a window 1280 px
    wide, scroll the table to the right to read Match.
    Next to the side panel, the results keep half of the width.
  - The Moonstone pagination under the table: 100 rows per page by default, or 25, 50 or 200.
- The header line of the results: the heading, such as "40 results with the whole word
  "wallaby"", then a badge that counts the selected properties, such as "3 selected", right after it,
  and at the right end of the line the Columns button and a Replace with… button ("Remplacer par…") in
  Moonstone's big size, as the Search button. Without room for one line, in a narrow window or beside the
  side panel, the buttons go to the right end of the next line, one under the other if the card is too
  narrow for both. Replace with… shows whenever results show. It is greyed out until a row is selected,
  and opens the replace dialog, where the editor types the replacement; only the dialog's Replace button
  changes content. A search cut at 200 items says so in a warning under that line.
- One replace dialog, the size of the screen but for a 16 px margin. A first card holds the search
  term (read-only), the replacement field, both 360 px wide at most, and a Preview button, the accent
  button of the card; Enter in the field also previews. Under the replacement field, a dropdown with the
  look of the Whole word one sets its case: "Keep original case" or "Strictly apply case", which is
  selected each time the dialog opens. With Match case checked, the dropdown is greyed out, since the
  replacement is written as typed. A replacement that only changes the case greys out Keep original case
  in the list. A line under the dropdown says why. A second card below shows the preview per item
  of the selected properties. On the line of its heading, a summary counts what the replacement changes in the
  whole selection, on every page: "5 occurrences in 3 properties in 2 content items". The footer holds the pagination of the preview on the left, then Cancel and
  Replace, a big accent button that stays greyed out until the preview shown matches the replacement
  term in the field and its case: a changed term or case option marks the preview out of date, with a
  banner that says which one changed, and a replacement always runs the term and case the editor checked. Once the preview is shown, the button names the items it changes, as the
  summary does: "Replace in 2 items". The progress and the result show in the same dialog.
  Each item of the preview is folded: its header names the item, shows its content type as a badge,
  counts the occurrences of the term that the replacement changes and the properties that hold them,
  such as "3 occurrences in 2 properties", and gives its path at the right, cut on the left past 80
  characters (whole on hover). A click unfolds it: each property that changes, named
  by its label and its technical name, such as "Title (jcr:title)", with its current value on the
  left and its new value on the right. The current value highlights each occurrence of the term; the
  new value highlights the text that the replacement writes only, and no word that was there already.
  A property that is not translated shows "All languages" beside
  its label, since the replacement changes it in every language of the site, and its item shows the
  mark in its header too. A site with one language shows no mark.
  The preview shows 20 items per page, or 10 or 50, with the Moonstone pagination under the list. The
  server builds the preview of the page shown only, and counts the summary of the whole selection
  without building its new values; the replacement applies to every selected item, on every page.

## 3. Architecture

### Frontend (React + Moonstone, TypeScript)
- A UI extension of the app shell 4, built with Vite and `@jahia/vite-federation-plugin`
  (`vite.config.ts`). `package.json` is the federation manifest: `peerDependencies` are the libraries
  the app shell provides, `dependencies` are bundled and shared.
- Registration bootstrap:
  - `src/javascript/init.ts`
  - `src/javascript/AdminPanel.register.ts`
- Route + app registration (an admin route on `jcontent`, the apps target of jContent's Additional
  accordion):
  - `src/javascript/AdminPanel/AdminPanel.routes.tsx`
- Main feature:
  - `src/javascript/SearchAndReplace/SearchAndReplace.tsx`
  - `src/javascript/SearchAndReplace/components/*`
  - `src/javascript/SearchAndReplace/utils/highlight.utils.tsx`
  - `src/javascript/SearchAndReplace/utils/rows.utils.ts` (one row per matching property)
  - `src/javascript/SearchAndReplace/rowActions/RowActions.register.tsx` (the menu of a row and its
    actions, in the `@jahia/ui-extender` registry; the menu and Edit are jContent's)
  - `src/javascript/SearchAndReplace/components/ResultSidePanel.tsx` (jContent's side panel, from
    `@jahia/jcontent`)
- Styles: one CSS module per component (`*.module.scss`), with the spacing unit, the card and the
  highlight in `src/javascript/SearchAndReplace/_shared.scss`. CSS modules hash the class names: a test
  selects text, roles or `data-*` attributes, never a class of the module.

### Backend (GraphQL + OSGi + JCR)
- GraphQL extensions:
  - `src/main/java/org/jahia/modules/searchandreplace/graphql/SearchAndReplaceQueryExtension.java`
  - `src/main/java/org/jahia/modules/searchandreplace/graphql/SearchAndReplaceMutationExtension.java`
- Provider registration:
  - `src/main/java/org/jahia/modules/searchandreplace/graphql/SearchAndReplaceExtensionsProvider.java`
- GraphQL fields:
  - `src/main/java/org/jahia/modules/searchandreplace/graphql/SearchAndReplaceQueries.java` (read-only)
  - `src/main/java/org/jahia/modules/searchandreplace/graphql/SearchAndReplaceMutations.java` (writes)
  - `src/main/java/org/jahia/modules/searchandreplace/graphql/SiteAccess.java` (session and permission)
- Replacement rules (`src/main/java/org/jahia/modules/searchandreplace/service/`):
  - `TextFields` (which properties are text), `TextReplacer` (plain and rich text), `ReplaceEngine`
    (preview and write of the named properties of one item)
- Permission: `src/main/import/permissions.xml`

## 4. GraphQL Contract

The module adds `searchAndReplace` on `Query` (read-only fields) and on `Mutation` (the write).
graphql-java-annotations drops the `get` prefix of the Java methods: the fields are `nodeTypes` and
`nodeTypeProperties`.

### Query operations
- `searchNodes(termToSearch, siteKey, language, filters, limit, offset, matchCase, wordMatch)`
- `nodeTypes(siteKey)`
- `nodeTypeProperties(siteKey, nodeType)`
- `previewReplace(siteKey, properties, termToReplace, replacementTerm, language, searchMode, wordMatch, replacementCase)`:
  one preview per item, in the order of `properties`, with each of its properties that
  `replaceInNodes` would change, without writing; an item that cannot be read or would fail gets an
  `error` instead of failing the call, and a `failure` with the same fields as the errors of
  `replaceInNodes`. The `label` of a property preview is the label of its definition in
  `language`, such as "Title", or its name when the definition has none. The `occurrences` of a
  property preview count the occurrences of the term that the replacement changes in it, the way it
  matches: in its case with `EXACT_MATCH`, and in the text of rich text only, never in its markup. An
  occurrence that its replacement leaves as it is does not count. `sharedByAllLanguages` is true when
  the property is not translated: the replacement changes it in every language of the item. `written`
  lists the parts of `newValue` that the replacement writes, one `{start, end}` per occurrence that it
  changes, in order, in UTF-16 code units as JavaScript string indexes count; the values of a multiple
  property are joined with a line break, as in `newValue`. The replace dialog shows this preview, one
  page of items at a time: it sends the properties of the items of the page shown only.
- `previewReplaceSummary(siteKey, properties, termToReplace, replacementTerm, language, searchMode, wordMatch, replacementCase)`:
  the same arguments, rules and limits as `previewReplace`, summed up: `occurrences`, `properties` and
  `items` that the replacement changes. An item that cannot be previewed, a locked item included, counts in `failedItems` only,
  and the dialog then names how many items may fail. It counts without building the new values. The
  replace dialog sends it the properties of the whole selection, once per preview.

### Mutation operations
- `replaceInNodes(siteKey, properties, termToReplace, replacementTerm, language, searchMode, wordMatch, replacementCase)`

### Input/Enums
- `InputSearchAndReplaceSearchFiltersInput` (generated from `SearchAndReplaceSearchFiltersInput`)
- `SearchAndReplaceWordMatch`: `WHOLE_WORD`, the default when `wordMatch` is absent, or `PART_OF_WORD`.
  Send the `wordMatch` of the search to the preview and the replacement. `WHOLE_WORD` applies to a
  `REGEX` match too: send `PART_OF_WORD` to change "aab" in "xaab" with `(a+)+b`.
- `SearchAndReplaceReplacementCase`: `AS_TYPED`, the default when `replacementCase` is absent, or
  `KEEP_ORIGINAL`. Send the same value to the preview and the replacement.
  - `nodeType`
  - `nodeTypes`
  - `createdBefore`
  - `createdAfter`
  - `modifiedBefore`
  - `modifiedAfter`
  - `path`
  - `properties`
  - `publicationStatuses`
  - `lockStatuses`
  - `workInProgress`
- `SearchAndReplacePublicationStatus`
  - `NEVER_PUBLISHED`
  - `UNPUBLISHED`
  - `MARKED_FOR_DELETION`
  - `PUBLISHED`
  - `MODIFIED`
- `SearchAndReplaceLockStatus`
  - `NOT_LOCKED`
  - `LOCKED_BY_ME`
  - `LOCKED`
- `SearchAndReplaceLockKind`
  - `USER`
  - `PUBLICATION_WORKFLOW`
  - `MARKED_FOR_DELETION`
- `SearchAndReplaceWorkInProgress`
  - `OFF`
  - `LANGUAGE`
  - `ALL_CONTENT`
- `InputSearchAndReplacePropertyRef` (generated from `SearchAndReplacePropertyRef`): one property of
  one item, a row of the search
  - `nodeUuid`
  - `name`
- `SearchAndReplaceSearchMode`
  - `EXACT_MATCH`
  - `CASE_INSENSITIVE`
  - `REGEX`

### Example search query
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
        publicationStatus
        publicationStatusUser
        publicationStatusDate
        lockStatus
        workInProgress
        parentContainerPath
        matchingProperties {
          name
          label
          value
          replaceable
          notReplaceableReason
          sharedByAllLanguages
        }
      }
    }
  }
}
```

### Example replace mutation
```graphql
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
        nodePath
        message
        reason
        property
        propertyLabel
        maxLength
      }
    }
  }
}
```

With `properties` such as `[{"nodeUuid": "<uuid of a news>", "name": "desc"}]`: the text of that news
only.

## 5. Security Notes

- **Permission:** every field that takes a site key requires the `searchAndReplace` permission on the
  site node. It is declared under `site-admin`, so `site-administrator` holds it; grant it to another
  role (Administration > Roles) to open the tool to editors. A missing site and a missing permission both
  answer `Permission denied`.
- **Caller's session:** every field runs with the calling user's session in the `default` workspace and
  the selected language. Search returns only nodes the user can read; a replacement fails on any node
  the user may not change (ACL, per-language write right, lock), reported per node in `failedNodes`.
- **Reads and writes are separate:** `replaceInNodes` exists on `Mutation` only.
- Replacement is bounded to the requested site path (`/sites/{siteKey}/`) and to the selected properties
  that are text fields, as section 2 describes.
- User inputs are validated (`siteKey`, `language`, `nodeType`, property names, regex pattern).
- HTML shown in previews/results is sanitized (scriptable elements and unsafe attributes removed).
- The jContent app is shown only to users holding the permission on a site where the module is enabled.
- A `REGEX` replacement stops after 2 seconds on one value, and 10 seconds on all the values of one call
  (the node is reported as failed).
- Argument errors (invalid site key, too many items or properties, invalid property name, invalid regular
  expression) are returned with their message.

## 6. Performance Notes

- Whole word runs the indexed full-text query; the traversal of every node of the search scope, the site
  or the path of the filter, runs only when the index finds no item, such as for a typo. Part of a word
  always runs the traversal.
- Each result reads its node and its translation node, never its children.
- Result processing is deduplicated per resolved content node.
- Guardrails:
  - `limit`: default 200, maximum 1000 items per search
  - 200 items and 2000 properties per replacement and per preview
  - 2 seconds per value and 10 seconds per call for a regular expression
  - `offset`: at most 10,000 items skipped
  - a replacement at most doubles a value, or adds 10,000 characters to a shorter one
  - `MAX_SCAN_CANDIDATES = 250000`
  - `MAX_SEARCH_TERM_LENGTH = 512`
  - `MAX_FILTER_PROPERTIES = 500`
- The replace dialog reuses the rows of the search instead of searching again.
- A performance test measures the search, the preview and the replacement on a generated site of
  10,000 news (see Tests). [`tests/performance/REPORT.md`](tests/performance/REPORT.md) gives the
  times and the server load of a run, and says whether these limits hold.

## 7. Date Filter Behavior

- Date filters can be provided as:
  - `yyyy-MM-dd`
  - `dd/MM/yyyy`
  - `dd-MM-yyyy`
  - `MM/dd/yyyy`
  - ISO datetime formats
- `start` dates are interpreted as start-of-day.
- `end` dates are interpreted as end-of-day.

## 8. Build and Packaging

### Prerequisites
- Jahia with jContent 3.8.1 or later and app-shell 4.0 or later (`jahia-depends` in `pom.xml`).
- JDK 17 and Maven 3.8, pinned in `mise.toml` (`mise install`). frontend-maven-plugin 2.0.1 needs
  JDK 17 (the classes still target Java 11); Maven 3.9 writes a wrong `Import-Package` while the build
  stays green.

### Standard build
```bash
mvn clean install
```

This build:
- Installs Node `v22.21.0` and Yarn `v1.22.22` via `frontend-maven-plugin`.
- Runs `yarn build`: lint (oxlint, with the shared rules of `Jahia/jahia-dev` that `oxlint.config.ts` loads), type check (`gql.tada check` of the queries against `schema.graphql`, then `tsc`), the unit tests of the UI (Vitest), then `vite build` into `src/main/resources/javascript/apps`.
- Packages OSGi bundle:
  - `target/search-and-replace-<version>.jar`

### Frontend-only build (local)
```bash
yarn build
```

## 9. Deployment

- Deploy `target/search-and-replace-<version>.jar` using Jahia Module Manager or your deployment pipeline.
- Ensure the module is installed on the target site (`requireModuleInstalledOnSite: "search-and-replace"` is enforced in UI registration).

## 10. Developer Commands

```bash
yarn lint
yarn lint:fix
yarn typecheck
yarn test
yarn watch
yarn build
mvn -q -DskipTests compile
```

### Format

dprint formats the files that a change adds, with the shared configuration of `Jahia/jahia-dev` that
`dprint.json` extends. A file that a change only edits keeps its format. mise installs dprint from
`mise.toml`. A Java file also needs the native
[palantir-java-format](https://repo1.maven.org/maven2/com/palantir/javaformat/palantir-java-format-native/)
on the `PATH`, as `palantir-java-format`.

```bash
mise exec -- scripts/format-added-files.sh fmt     # format the files that the branch adds to origin/main
mise exec -- scripts/format-added-files.sh check   # what the build workflow runs on a pull request
```

### GraphQL schema

The UI writes its queries with `graphql()` of [gql.tada](https://gql-tada.0no.co/), which types each
query and its result from `schema.graphql`. `yarn typecheck` fails on a field that the schema lacks: for
example, `uuidd` instead of `uuid` in `SEARCH_NODES_QUERY`. The result types are `ResultOf` of each query,
in `SearchAndReplace.gql-results.ts`, which also reads each result into the types of the module.

When the API of the module or of a module it queries changes, write `schema.graphql` again from a Jahia
that runs the new module (Jahia answers an introspection for a signed-in user only):

```bash
JAHIA_PASSWORD=<root password> mise exec -- scripts/update-graphql-schema.sh http://localhost:8080
```

### Continuous integration

`.github/workflows/build.yml` builds the module and runs the unit tests on every pull request (stacked
ones included) and on every push to `main`, with the toolchain of `mise.toml`, and keeps the bundle as a
build artifact for 14 days. A second job, beside the build, runs `yarn typecheck` in `tests/`. A third one
checks the format of the files that the pull request adds, with `scripts/format-added-files.sh`. A job
after the build starts the public `jahia/jahia-ee:8.2.3.7` image, installs the jar and the modules the
suite needs (`tests/ci/provision.sh`), and runs the Cypress suite. It needs no secret, so a pull request
from a fork runs it too. The suite also runs locally (below).

### Tests

- Unit tests (`src/test/java`, run by `mvn install`): plain and rich text replacement, system names,
  which property definitions are text fields, the arguments of a search and of a replacement.
- Unit tests of the UI (`src/javascript/**/*.test.ts`, Vitest, run by `yarn build` and so by `mvn install`):
  the selection line, the rows and their sort, the filters, the link to the parent, the failure messages
  and the reading of the GraphQL results. Each test checks a rule that the editor or the server relies on,
  with no snapshot. `yarn test` runs them alone.
- Cypress (`tests/`, against a running Jahia with the module deployed): who may search and replace
  (site administrator allowed; an editor without the permission, another site's administrator and a
  write sent as a query refused, each checked past the API filter), one match per property, the
  selected properties only, text fields, rich text and its links, apostrophes and accents, case and
  whole words, locked items, languages, and the primary flow in the jContent app. One suite checks
  every count the app shows, from the selection to the result of a replacement, against the values
  written.
  Three suites read every value of the site before and after a replacement, in both workspaces and
  languages: no property other than a text field changes, and nothing but the selected pairs, whether
  they are sent to the API or selected in the jContent app across pages, sorts, filters and languages.
  They install a test module of their own, `search-and-replace-test-definitions`, and remove it.

```bash
cd tests && yarn install
JAHIA_URL=http://localhost:8080 SUPER_USER_PASSWORD=root1234 yarn e2e:ci
```

Fixture sites are built from `dx-base-demo-templates`; on an instance without it set
`CYPRESS_SNR_TEMPLATE_SET` to an installed template set (for example `classic-templates`).

- Mutation check of the guards: `scripts/mutation/run-mutants.sh` (same environment variables) disables
  each security or selection check in turn, redeploys, and expects its Cypress spec to fail.
- Performance test (`tests/performance/`, Node 22, nothing to install): generates a site of 10,000 news
  in English and French on its first run, then times each step and reads the load of the server (heap,
  JCR queries and reads). Run it before a release, on a local Jahia only:

```bash
JAHIA_URL=http://localhost:8080 SUPER_USER_PASSWORD=root1234 node tests/performance/run.mjs
```

## 11. Troubleshooting

### `Field 'searchAndReplace' in type 'Mutation' is undefined`
- Deployed bundle does not match current code or extension is not loaded.
- Check module state and restart/redeploy if needed.

### Query validation error on input type
- Use `InputSearchAndReplaceSearchFiltersInput` in GraphQL queries (generated input type name).

### No result for known richtext keyword
- Verify the selected language matches the translated content language.
- Validate the keyword with accents/diacritics exactly as expected; matching is accent-tolerant but language context still matters.

### Replacement fails on protected/read-only properties
- Protected properties are intentionally excluded from replacement.

## 12. Localization

- English: `src/main/resources/javascript/locales/en.json`
- French: `src/main/resources/javascript/locales/fr.json`

## 13. Repository Structure (Quick Map)

```text
src/main/java/org/jahia/modules/searchandreplace/graphql/   # GraphQL fields, session and permission
src/main/java/org/jahia/modules/searchandreplace/service/   # text fields, replacer, replace engine
src/main/import/permissions.xml                             # searchAndReplace permission (under site-admin)
tests/                                                      # Cypress suite
tests/performance/                                          # performance test, its site generator and report
scripts/mutation/                                           # mutation check of the guards
src/main/resources/javascript/locales/                      # i18n labels
src/javascript/AdminPanel/                                  # Jahia route registration
src/javascript/SearchAndReplace/                            # UI feature (search, filters, table, replace modal)
```

## 14. Agent harness

`.agents/` holds this module's architecture and decisions for AI agents and developers. Generic Jahia
knowledge (UI extensions, GraphQL security, Cypress) lives in the AIStartupKit harness it links to.

## 15. License

MIT, see [LICENSE](LICENSE).
