# Changelog

## 2.0.0 (2026-12-17)

A major version: `searchNodes`, `previewReplace` and `replaceInNodes` take new arguments (Breaking, under API).

### Interface

- The results table shows its columns in this order: Name, Content Type, Path, Property,
  Internationalized, then Lock, Work in progress, Created and Modified when the editor shows them, and
  Match. The Columns menu lists them in the same order.
- The Name column shows the name in the regular weight of the body text, not in bold.
- Each item of the Columns menu shows a Moonstone checkbox, which is blue when the column is shown.
- The app is listed in jContent's Additional accordion, with the other apps
  (`/jcontent/<site>/<language>/apps/SearchAndReplaceAction`). The module no longer adds a Content
  Tools accordion.
- The search language starts on the language of jContent's language switcher, and follows the switcher
  when the editor changes it; it started on the UI language. The editor can still pick another language
  in the list.
- The results table uses the Moonstone DataTable as jContent's tables and browse-content-types do. Each
  column but the matching text sorts from its header, and the table starts sorted by name. The Moonstone
  pagination sits under the table. The table keeps Moonstone's look and rows of Moonstone's height,
  except that a row stays on one line, each column keeps a minimum width, and the checkbox of a row that
  cannot be selected is greyed out.
- A row shows its matches on one line, which scrolls on hover. A rich text shows as plain text, from a
  little before the first match. The "Show all matches" button is gone.
- The results table shows 100 rows per page by default instead of 25. The options 25, 50, 100 and 200
  stay.
- The filters sit in a bar in the search card, below the search options, as in
  browse-content-types and site-history. The bar shows before the first search, so an editor can set a
  path or a content type first. Content type and path are always in the bar, as empty chips until the
  editor picks a value, and Add filter offers created date and modified date. A chip changes or clears its filter. The Filters button
  and its panel are gone. The filters apply when the editor clicks Search or presses Enter: a change of
  filter no longer runs the search again, so the results and the selection stay, and a line beside the
  Search button says to click Search, while Search can run. A value picked in a filter shows on its chip at once, and the
  selectors have a Close button instead of Cancel and Apply. With a selector open, one click on Search
  closes it and runs the search (Jahia/search-and-replace-jcontent#62). With no results, Clear filters empties
  the bar and runs the search again. The bar is a copy of the Moonstone `CollectionBar`, which no Moonstone release
  has yet.
- In the Content type and Publication status selectors, two checkboxes sit 14 px apart instead of 19,
  and the first content type sits 14 px below the search field instead of 9.5, so it no longer touches
  the field (Jahia/search-and-replace-jcontent#97).
- New path filter: the results keep the item at a path and the items below it, such as
  `/sites/digitall/home/news`. A typed path or the jContent picker sets it.
- The button that opens the replace dialog sits at the right end of the header line of the results; it
  was the Replace button in the header of the screen. It says "Replace with…" ("Remplacer par…"), the step it
  opens, and holds no count. It shows whenever results show, greyed out until
  a row is selected. "Replace" alone now labels only the dialog's button that changes content. The chip
  beside the results heading counts the selected properties; for one row it says "1 selected" ("1
  sélectionné"), where the French chip said "1 sélectionnés".
- A row whose rich text links to an item or an image that no longer exists cannot be selected, and says
  why: a replacement would remove the link (Jahia/search-and-replace-jcontent#69).
- The search field is a Moonstone `SearchInput`, as the search fields of jContent. Its cross empties the
  term, the results and the selection; the filters stay in the bar for the next search. The Clear Search button of
  the header is gone.
- The results show one row per matching property instead of one per item: a news with the term in its
  title and its body gives two rows. A row shows the item, the property and the matching text, and
  selecting it selects that property of that item: replacing the body row leaves the title as it is. A
  property the replacement never changes shows its reason, and its row cannot be selected. A match in
  the content of a page's area is a row of that content, not of the page. The replace dialog no longer
  asks which properties to change.
- A Match case box sits under the search field, off by
  default. Checked, the search finds the term in its case only, and the preview and the replacement
  keep that case: "Acme" changes "Acme Corp" and leaves "ACME CORP" as it is. The search row keeps the
  language list and the field, so the field keeps its width.
- As the filters, the two search options apply when the editor clicks Search or presses Enter: checking
  or unchecking one no longer runs the search again, so the results and the selection stay. The results
  shown, their highlight and the replacement keep the options of the search that found them. The line
  beside the Search button now says "Click Search to apply the changes" ("Cliquez sur Rechercher pour
  appliquer les modifications"), for the options and the filters (Jahia/search-and-replace-jcontent#75).
- A list beside Match case says how the term matches the words: "Whole word" ("Mot entier"), the
  default, or "Part of a word (slower)" ("Partie de mot (plus lent)"). It replaces the Whole word box and
  the "Also find parts of words" box (Jahia/search-and-replace-jcontent#88,
  Jahia/search-and-replace-jcontent#106).
  - Whole word lists the hits that no letter, digit or underscore touches. The preview and the
    replacement change no hit inside a longer word. Example: "lux" finds "a lux finish", and leaves
    "luxe", "luxury" and "deluxe" alone.
  - Whole word also finds a word that the search index skips, such as "the", and a French or Italian word
    after an elided word, such as "agence" in "frais d'agence".
  - Part of a word reads every text of the site, or of the path filter, and finds the term inside longer
    words too: "lux" finds "luxe", "luxury" and "deluxe". The row of a hit inside a longer word says
    "part of a longer word" ("fait partie d'un mot plus long") and stays selectable.
  - Before, the search found a word through its root in the index: "lux" found "luxe" and missed
    "luxury". The box to find parts of words read the site only when the index found nothing.
  - The results heading names the value and the term, such as `5 results containing "lux"`
    (`5 résultats contenant "lux"`). An empty result names them too, and suggests Part of a
    word after a whole-word search.
- A dropdown under the replacement field, with the look of the Whole word dropdown of the search card,
  sets its case: "Keep original case" ("Conserver la casse d'origine") or "Strictly apply case"
  ("Appliquer strictement la casse"), selected each time the dialog opens. Strictly apply case writes the
  replacement as typed. Keep original case writes it in the case of each hit: replacing "dwarves" with
  "wood Elves" turns "Dwarves, dwarves, DWARVES and dWARVES" into "Wood Elves, wood elves, WOOD ELVES and
  wood Elves". With Match case checked, the dropdown is greyed out and the replacement is written as typed.
  A replacement that only changes the case, such as "Deathless" to "deathless", greys out Keep original
  case in the list. A line under the dropdown says why. The preview shows each replacement as it will be
  written, and a change of option marks it out of date, with a banner that says the case option changed
  (Jahia/search-and-replace-jcontent#89, Jahia/search-and-replace-jcontent#114).
- A search with one apostrophe also lists the hits with the other, straight (') or typographic (’), as a
  different spelling that cannot be selected, as for accents: `Durin's` lists "Durin’s Bane" too. The
  reason now says "only inside markup, with other accents or apostrophes, or split by formatting"
  (Jahia/search-and-replace-jcontent#86).
- The content language applies at the next search too: a change in the language list, or in jContent's
  language switcher, which the list follows, no longer runs the search again. The results shown, their
  edit links and the replacement keep the language of the search that found them: with English rows
  selected and French picked in the list, a replacement changes the English values
  (Jahia/search-and-replace-jcontent#80).
- The language list sits at the left of the search field; it was at its right.
- The Search button sits at the right end of the last line of the search card, the line of the filter
  bar; it was beside the search field. Enter in the field still searches, and the button stays greyed
  out while the field is empty.
- The chips at the bottom of the search card that repeated the search, such as "Search: "paris"" and
  "Language: French (fr)", are gone.
- Each row ends with three dots, as in browse-content-types. Their menu holds Edit, which opens the
  item in Content Editor in the language of the search; Open parent in jContent, which opens its parent
  page, content folder or media folder in a new tab, and is absent on the home page, whose parent is the
  site; and Open in side panel, which shows the item in jContent's side panel. The panel opens below the
  search card, at the right of the results, and stays in view while the page scrolls the results. The
  link to the parent is gone from the Path column.
- The replace dialog keeps more height for the preview on a short screen: 312 px for the list at
  1440 x 700, instead of 134 px. The dialog leaves a 16 px margin instead of 32 px, its cards take 16 px
  of padding instead of 24 px, the summary sits on the line of the preview heading, and the pagination
  of the preview moves to the footer, left of Cancel and Replace.
- The preview of the replace dialog folds each item: its header names the item. A click unfolds it, with
  each value before and after side by side.
- The preview of the replace dialog shows one page of items at a time, 20 by default, with the Moonstone
  pagination in the footer of the dialog. Each page asks the server for the preview of its items only, so a preview
  of 200 items no longer loads them all at once. The replacement still applies to every selected item,
  on every page. The heading, the summary, the pager and the Replace button give the count, and no
  sentence repeats it (Jahia/search-and-replace-jcontent#114).
- Each item of the preview shows its content type as a badge next to its name, such as "Agence Paris"
  and "News entry", and its path at the top right. A path longer than 80 characters keeps its end, such
  as "…/news/2026/agence-paris", and shows whole on hover. Two items with the same name no longer look
  the same.
- The results list every place the term appears, also those a replacement does not change, as rows that
  cannot be selected. New: a row for the system name of an item, such as `agence-paris` for "agence",
  and a row for a reference to an item whose system name or title holds the term, which shows that
  item's title and path. Such an item, or a content reference to it, used to be missing from the
  results.
- An unfolded item of the preview names each property by its label, one size bigger, then its technical
  name, such as "Title (jcr:title)"; a property with no label shows its technical name once. The
  "Before" and "After" badges are gone: the current value stays on the left and the new value on the
  right.
- The replace dialog is one dialog, the size of the screen but for a 32 px margin, instead of a small
  dialog for the replacement term and a large one for the preview. A first card holds the search term,
  the replacement field and the Preview button; Enter in the field also previews. The preview shows in a
  second card below, so an editor can try another term without losing sight of it. The Back button is
  gone. Replace, renamed from "Execute Replace", is a big accent button in the footer, beside Cancel; it
  stays greyed out until the preview shown matches the replacement term in the field, and a changed term
  marks the preview out of date.
- In the replace dialog, the search field and the replacement field are 360 px wide at most, instead of
  half the dialog each, and Preview is the accent button of the card, filled instead of outlined. Each
  item of the preview counts the occurrences of the term that the replacement changes and the properties
  that hold them, such as "3 occurrences in 2 properties" ("3 occurrences dans 2 propriétés"). An
  occurrence that its replacement leaves as it is, such as "Acme" when "acme" becomes "Acme", does not
  count. Under the heading of the preview, a summary counts what the replacement changes in the whole
  selection, on every page: "5 occurrences in 3 properties in 2 content items" ("5 occurrences dans 3
  propriétés de 2 contenus") (Jahia/search-and-replace-jcontent#63).
- An eye shows on the result row under the pointer, beside the three dots, as jContent's lists show their
  row actions. One click on it opens the item in jContent's side panel, without selecting or unselecting
  the row. The eye also shows on the row a keyboard user is in, and on the row that opened the side
  panel, which is highlighted; the other rows of that item stay as they are. The three-dots menu keeps its Open in side panel entry. A row stays on one line when the side
  panel narrows the table; its actions used to drop under the row.
- A failure no longer passes in silence. The replace dialog names how many selected items could not be
  previewed, as the replacement may fail on them. The side panel says when it cannot open an item. The
  Content type filter says when the content types of the site could not be loaded.
- The preview marks a field that is not translated with "All languages" ("Toutes les langues") beside
  its label, since the replacement changes it in every language of the site. An item that holds such a
  field shows the mark in its header too, so the mark shows while the item is folded. A site with one
  language shows no mark (Jahia/search-and-replace-jcontent#81).
- The results table has an Internationalized column ("Internationalisé"): "yes (i18n)" ("oui (i18n)")
  for a translated property, "no (shared)" ("non (partagé)") for a property that every language of the
  item shares, such as a field that is not translated or the system name (Jahia/search-and-replace-jcontent#81).
- The Modified column shows the last modification of the item, as jContent does: the later of a change of
  the item itself, such as a tag, and a change of its text in the language of the search. It showed the
  last change of the text. Its time is in the time zone of the browser; it was the time of the server
  (Jahia/search-and-replace-jcontent#85).
- New publication status filter, always in the bar after Path: Never published, Unpublished, Marked for
  deletion, Published and Modified, the statuses jContent shows in its lists, in the language of the
  search. The editor can tick several. Example: Modified keeps the items published, then changed in this
  language (Jahia/search-and-replace-jcontent#93).
- Each row of the results table shows the publication status of its item in the language of the search
  as jContent's lists do: a 6 px border on the left edge of the row, in jContent's colour of the status.
  Under the pointer, the border opens on jContent's message, such as "Published by root on December 8,
  2026 at 10:42 AM" or "This content has never been published". The colours are dark grey for Never
  published, grey for Unpublished, red for Marked for deletion, green for Published and orange for
  Modified (Jahia/search-and-replace-jcontent#102).
- No column of the results table gets narrower than its minimum width: when the columns need more width
  than the card has, the table scrolls sideways, its header with its rows, and the page does not. Name,
  Path and Match keep about 20 characters (168, 147 and 260 px); Property, Internationalized, Content
  type and Modified show their whole header, with its sort arrow, and their whole values.
  The table needs about 1420 px (1450 px in French), so it fits from a window about 1920 px wide with
  jContent's menus open, and looks as before there: the columns share the width and the header sticks to
  the top of the page. When it scrolls, the table fits in the part of the page in view, with its header
  and its scrollbar, as jContent's lists do, and the eye and the three dots stay at its right edge. Next
  to the side panel, the results keep half of the width, so the panel gives way in a narrow window: 582 px
  instead of 600 at 1600 px, 222 px at 880 px. In French at 880 px, the Search button no longer leaves the
  search card (Jahia/search-and-replace-jcontent#104).
- The results table has three columns between Internationalized and Modified, and the filter bar two filters
  after Publication status (Jahia/search-and-replace-jcontent#108). The filters are shown by default. The
  Lock and Work in progress columns are hidden by default, and the Columns menu shows them:
  - Lock ("Verrouillage"): nothing for an item that is not locked, as in jContent, else a grey chip with a
    lock. "Locked by me" means the editor holds the lock, and "Locked" means the editor cannot edit the
    item. A replacement skips both; the chip is red on an item
    marked for deletion. The tooltip names the lock: "Locked by snr-editor", "Locked by a publication
    workflow" or "Locked: marked for deletion".
  - Work in progress ("Travail en cours"), in the language of the search: nothing when it is off, else a
    yellow chip with a wrench, "All content" or "This language", with jContent's tooltip, such as "Work in
    progress: en, fr (excluding non-localized properties)". An item in work in progress in French only
    shows nothing in an English search.
  - Created ("Créé"): when the item was created, in the format and the time zone of Modified.
  - The Lock filter keeps Not locked, Locked by me or Locked, and the Work in progress filter keeps Off,
    This language or All content. The server applies them, as it applies the Publication status filter.
    Example: Lock "Not locked" with Publication status "Published" keeps the published items that a
    replacement can change.
  - Lock sorts Not locked, Locked by me, Locked. Work in progress sorts Off, This language, All content.
    Created sorts by date. Lock holds the whole chip "Locked by me" (144 px) or "Verrouillé par moi"
    (160 px), and Work in progress its whole header with its sort arrow (168 px). With the three columns,
    the table needs about 1870 px (1920 px in French).
- The editor chooses the columns of the results table (Jahia/search-and-replace-jcontent#110). A Columns
  button ("Colonnes"), left of Replace with…, opens the list of the columns, each with a checkbox. A
  click, Enter or Space shows or hides a column, and Escape closes the list. Name and Match always stay
  shown ("Always shown"). The browser keeps the choice across searches and reloads, for every site and
  every account that signs in to it. Created and Modified are hidden by default. Only the shown columns
  count in the width the table needs before it scrolls: about 1560 px with the default columns (1575 px
  in French), 280 px more with Created and Modified. Hiding the column that sorts the table sorts it by
  name.
- The Path column keeps 280 px instead of 147 px. It shows the end of the path, which names the item, and
  cuts its start with an ellipsis; a path that fits shows whole, from the left edge. The cell scrolls
  sideways on hover, as the Match cell does, and its tooltip holds the whole path.

- A row whose item is locked cannot be selected, and says why: the item waits for publication approval,
  it is marked for deletion, another user locked it, or the editor locked it
  (Jahia/search-and-replace-jcontent#83). The Match cell ("Correspondance") gives the reason, such as
  "you locked the item". The API gives an item that the caller locked the reason `LOCKED_BY_ME`, and the
  preview and the replacement refuse it with the failure `LOCKED_BY_ME`. A selected item that fails shows its message in the language of the
  UI, in the preview and after the replacement, and the message names the property at fault and what to
  do: "Le remplacement rendrait Text (text) plus long que 10 240 caractères : utilisez un terme de
  remplacement plus court." (Jahia/search-and-replace-jcontent#84). The preview no longer says that
  nothing will change when a selected item failed.
- One header line holds the count of results, the badge of the selection right after it, and the Columns
  and Replace with… buttons at its right end (Jahia/search-and-replace-jcontent#112). The badge sat at the
  right end of the heading's line, and the buttons on a line of their own. Replace with… takes Moonstone's
  big size (32 px high instead of 24), as the Search button and jContent's Publish button. Without room
  for one line, the buttons go to the right end of the next line; beside the side panel in a narrow
  window, Columns no longer overflows the card. The warning of a search cut at 200 items sits under the
  line, and its text wraps in a narrow card.
- A selection line between the Replace with… button and the results table says what the selection holds
  beyond the page shown, and offers to select every result (Jahia/search-and-replace-jcontent#95). After
  a click on the header checkbox it says "All 84 results on this page are selected." with a link "Select
  the 129 results that can be replaced"; on another page, "84 results are selected on other pages."; once
  every result is selected, "All 129 results that can be replaced are selected." with "Clear selection".
  Greyed rows never count, and the line says "Select all 177 results" when every row can be replaced. It
  shows only while the results take more than one page, and a screen reader reads each change. The header
  checkbox shows the page shown: a tick when every row of the page that can be replaced is selected, a dash
  for some, nothing for none, and it is disabled on a page with no row to replace; it showed the whole
  selection. Once a preview is shown, the dialog's Replace button names the items it changes: "Replace in
  86 items" ("Remplacer dans 86 contenus").
- The new value of the preview highlights only the text that the replacement writes. It highlighted
  every word equal to the replacement, in any case, words that were there already included
  (Jahia/search-and-replace-jcontent#116).
- The preview of a rich text shows each heading in bold, at the size of the text, on every page load.
  The headings were bold or plain from one load to the next, depending on the CSS that other modules
  added to the page (Jahia/search-and-replace-jcontent#126).

### API

- The `label` of a property in `previewReplace` is the label of its definition in the language of the
  request, such as "Title" for `jcr:title`. It was the name of the property.
- `SearchAndReplaceSearchFiltersInput` has `publicationStatuses`, a list of the new enum
  `SearchAndReplacePublicationStatus`: `NEVER_PUBLISHED`, `UNPUBLISHED`, `MARKED_FOR_DELETION`,
  `PUBLISHED`, `MODIFIED`. The search keeps a result with one of them in its language. An item marked for
  deletion has `MARKED_FOR_DELETION`, published or not (Jahia/search-and-replace-jcontent#93).
- `SearchAndReplaceSearchResultNode` has `publicationStatus`, the status of the item in the language of
  the search, as the `publicationStatuses` filter reads it; null for an item in no such state
  (Jahia/search-and-replace-jcontent#102). `publicationStatusUser` and `publicationStatusDate` name who
  set the status and when: the last publication of a published item, the last modification of a modified
  item, the mark of an item marked for deletion, such as `root` and `2026-12-08T09:42:18Z`. Both are null
  for an item never published or unpublished.
- `SearchAndReplaceSearchFiltersInput` has `lockStatuses`, a list of the new enum
  `SearchAndReplaceLockStatus` (`NOT_LOCKED`, `LOCKED_BY_ME`, `LOCKED`), and `workInProgress`, a list of
  the new enum `SearchAndReplaceWorkInProgress` (`OFF`, `LANGUAGE`, `ALL_CONTENT`). The search keeps a
  result with one of them, for the user of the search and in its language
  (Jahia/search-and-replace-jcontent#108).
- `SearchAndReplaceSearchResultNode` has `lockStatus` and `workInProgress`, as these filters read them,
  `lockKind`, of the new enum `SearchAndReplaceLockKind` (`USER`, `PUBLICATION_WORKFLOW`,
  `MARKED_FOR_DELETION`), `lockOwners`, the users who hold a user lock, and `workInProgressLanguages`
  (Jahia/search-and-replace-jcontent#108).
- The server applies the filters. graphql-java-annotations built `SearchAndReplaceSearchFiltersInput`
  through its no-argument constructor, so every filter reached `searchNodes` empty; the screen only
  filtered the 200 rows it held. The input now has one constructor with a parameter per field.
- The content type filter applies to each result, not to the query: an i18n match counts for the type of
  its item. Before, a type filter on the query dropped every i18n match.
- `SearchAndReplaceSearchFiltersInput` has `nodeTypes`, a list: a result of any of the types is kept.
  `nodeType` stays.
- `SearchAndReplaceSearchFiltersInput` has a `path`. The search returns the item at that path and its
  descendants. A path outside the site, or with no item the user can read, is refused.
- Breaking: `previewReplace` and `replaceInNodes` take `properties`, a list of
  `SearchAndReplacePropertyRef` (`nodeUuid`, `name`), instead of `nodeUuids` and `propertiesToReplace`.
  Only the named properties change, if they are text fields; nothing below the item changes, so
  selecting a page no longer changes the content of its areas. At most 200 items and 2000 properties
  per call. `previewReplace` returns one preview per item, in the order of the list.
- `searchNodes` lists the matching properties of each item only, one match per property, and no longer
  those of its content down to the next page; `label` is the property name. The values of a multiple
  property that match make one match. Hidden properties, such as `j:fullpath`, are no longer listed; the
  system name has a match of its own, named `j:nodename`. The limit still counts items.
- `searchNodes` takes `matchCase`, off by default: on, a value matches only when it holds the term in
  its case. Accents and markup still fold.
- `searchNodes`, `previewReplace`, `previewReplaceSummary` and `replaceInNodes` take `wordMatch`, a
  `SearchAndReplaceWordMatch`: `WHOLE_WORD`, the default, or `PART_OF_WORD`. `WHOLE_WORD` leaves out a
  hit that a letter, a digit or an underscore touches. A match of `searchNodes` has `insideWord`, true
  when the replacement changes a hit inside a longer word (Jahia/search-and-replace-jcontent#88,
  Jahia/search-and-replace-jcontent#106).
- With `WHOLE_WORD`, `searchNodes` asks the index for the term, and for the term after an elided word,
  such as `d'`, `lorsqu'`, `dell'`, `un'` or the `O'` of Irish names: the index keeps "d'agence" as one
  word. When the index finds no item, as for a word it skips ("the"), the search reads every node of
  the scope. With `PART_OF_WORD`, it always reads every node of the scope, the site or the path filter.
- `searchNodes` treats the straight apostrophe, the typographic ones (’ ‘) and the modifier letter
  apostrophe (ʼ) as one, and asks the index for each of the straight and the typographic spellings: the
  index found "Durin’s" for `Durin's`, not the other way. A match with the other apostrophe is
  `DIFFERENT_SPELLING` (Jahia/search-and-replace-jcontent#86).
- `SearchAndReplaceNotReplaceableReason` has `SYSTEM_NAME` and `REFERENCE`. `searchNodes` lists the
  system name of an item as a match named `j:nodename`, and a reference or weak reference to an item
  whose system name or title holds the term as a match named after the reference property, with that
  item's title and path as its value. It also returns the items of the scope that refer to an item of the
  site whose system name or title holds the term: the index never finds them. They come after the items
  the index finds. `j:fullpath` stays out, so the name of a parent adds no match to its children. The
  search reads the references of at most 1,000 such items, and with a path filter at most 5,000 hits of
  the site to find them; past either bound, `truncated` is true.
- A content type filter that names no registered type, such as `foo:bar`, is refused: "Unknown content
  type". Before, the search answered no result and logged an error for each hit.
- A property preview of `previewReplace` has `occurrences`: the occurrences of the term that the
  replacement changes in it, in its case with `EXACT_MATCH`, and in the text of rich text only. New
  query field `previewReplaceSummary`, with the arguments of `previewReplace`, sums up the occurrences,
  properties and items that the replacement changes, without building the new values
  (Jahia/search-and-replace-jcontent#63).
- A property preview of `previewReplace` has `sharedByAllLanguages`: true when the property is not
  translated, so the replacement changes it in every language of the item
  (Jahia/search-and-replace-jcontent#81).
- `previewReplace`, `previewReplaceSummary` and `replaceInNodes` take `replacementCase`, a
  `SearchAndReplaceReplacementCase`: `AS_TYPED`, the default, writes the replacement as typed, as 1.1.0
  did; `KEEP_ORIGINAL` writes it in the case of each hit with `CASE_INSENSITIVE`: in lower case for
  "dwarf", in capitals for "DWARF", with a capital first letter and the rest as typed for "Dwarf", as
  typed otherwise. `KEEP_ORIGINAL` writes as typed a replacement that differs from the term only by its
  case, and any replacement with `EXACT_MATCH` or `REGEX` (Jahia/search-and-replace-jcontent#89,
  Jahia/search-and-replace-jcontent#114).
- A match of `searchNodes` has `sharedByAllLanguages` too, true for the system name
  (Jahia/search-and-replace-jcontent#81).
- A replacement may at most double the text of a property, or add 10,000 characters to a shorter text.
  Past that, `previewReplace` gives the item an error and `replaceInNodes` lists it in `failedNodes`;
  its text stays as it is.
- A regular expression runs for at most 2 seconds on one value and 10 seconds on all the values of one
  call. Past that, each item whose value it still reads gets the error: `previewReplace` gives it an
  error, and `replaceInNodes` lists it in `failedNodes`.
- `searchNodes` skips at most 10,000 items: a larger `offset` is refused with its message.
- Sped up the search, the preview and the replacement on long texts and rich texts. In a rich text, a comment
  without its end runs to the end of the value, as a browser reads it.
- `previewReplace` and `replaceInNodes` refuse a translation node named as an item, as they refuse an item
  outside the site: "Node not found in site", and nothing is written. Before, a request in one language
  that named the translation node of another language wrote that language's text, replaced, into its own
  language (Jahia/search-and-replace-jcontent#50).
- A replacement in a rich text keeps its links to pages and its images of the media library as Jahia
  stores them: their placeholders and their `j:referenceInField` children stay as they are
  (Jahia/search-and-replace-jcontent#69). A `>` inside a quoted attribute value, such as
  `title="a > b"`, no longer ends the tag: the address of a link after it was replaced as text, which
  pointed the link to another page. A rich text with a link or an image whose target no longer exists is
  not replaced: `searchNodes` gives its match the reason `MISSING_LINK_TARGET`, `previewReplace` gives
  the item an error, and `replaceInNodes` lists it in `failedNodes`. Before, the replacement saved the
  link as `#` and the image as `/missing-image.png`, and removed their references. A replacement that
  would change the links of a rich text, such as a regular expression that adds a link to a page, fails
  for that item.
- In rich text, a match no longer starts or ends inside a character reference
  (Jahia/search-and-replace-jcontent#70). Replacing `39` with `40` in `L&#39;agence a 39 ans` changed
  `&#39;`, an apostrophe, into `&#40;`, an opening parenthesis, and counted 2 occurrences; it now gives
  `L&#39;agence a 40 ans` and counts 1. A match inside a character reference only, such as `nbsp`, is
  listed as not replaceable.
- `previewReplaceSummary` has `failedItems`: the selected items whose preview carries an error. They
  count nothing else.
- The `label` of a match of `searchNodes` is the label of its definition, as in `previewReplace`.
- `nodeUuid` and `name` of `InputSearchAndReplacePropertyRef` are required (`String!`).
- With a content type filter, the scan of `PART_OF_WORD` reads the items of those types only.
- `created` and `lastModified` of `searchNodes` are ISO 8601 instants in UTC, such as
  `2026-12-05T13:52:18Z`; they had no time zone. `lastModified` and the modified date filters take the
  later of the item's own date and its translation's (Jahia/search-and-replace-jcontent#85).

- `searchNodes` gives a match of a locked item the reason `PUBLICATION_WORKFLOW`, `MARKED_FOR_DELETION`
  or `LOCKED`, and `previewReplace`, `previewReplaceSummary` and `replaceInNodes` refuse that item
  (Jahia/search-and-replace-jcontent#83). An item locked by the caller stays replaceable. Before, a
  replacement in a translated text changed an item that another user locked or that was marked for
  deletion, because Jahia checks only the lock of the translation for such a write.
- The errors of `replaceInNodes` and the new `failure` of a `previewReplace` item give a `reason`, and for
  a property at fault its `property`, its `propertyLabel` and, for `VALUE_TOO_LONG`, the `maxLength` of
  the value (Jahia/search-and-replace-jcontent#84). The message of a value too long names the property.
- Each property preview of `previewReplace` gives `written`, the parts of `newValue` that the replacement
  writes (Jahia/search-and-replace-jcontent#116).

### Build

- Requires jContent 3.8.1 and app-shell 4.0 (`jahia-depends`). The UI builds with Vite and
  `@jahia/vite-federation-plugin` 0.2.1 instead of webpack; the libraries the app shell provides are
  peer dependencies.
- The UI is TypeScript (the build runs the type check), with one CSS module per component; PropTypes are
  gone.
- The build lints the UI with oxlint and the shared rules of `Jahia/jahia-dev` `v1.0.0`, which
  `oxlint.config.ts` loads, instead of ESLint 8 and `@jahia/eslint-config`. Each finding of the new rules
  in existing code is marked where it stands (Jahia/search-and-replace-jcontent#118).
- dprint formats the files that a change adds, with the shared configuration of `Jahia/jahia-dev`
  `v1.0.0` that `dprint.json` extends. The build workflow checks them on each pull request
  (Jahia/search-and-replace-jcontent#120).
- The UI types its GraphQL queries from `schema.graphql` with gql.tada instead of `graphql-tag`, and
  the build fails on a field that the schema lacks. `scripts/update-graphql-schema.sh` writes the schema
  from a running Jahia (Jahia/search-and-replace-jcontent#121).
- Vitest 5 tests the functions of the UI that React does not render, and `yarn build` runs them
  (Jahia/search-and-replace-jcontent#124).
- Moonstone 2.21.1.
- `@floating-ui/react` and `clsx`, which the copied `CollectionBar` imports.
- A performance test, `node tests/performance/run.mjs`: it generates a site of 10,000 news in English
  and French, then measures the search, the preview and the replacement, with the time of each step and
  the load of the server (bytes allocated, garbage collections, JCR queries and reads).
  `tests/performance/REPORT.md` holds a run and the verdict on the limits.
- Functional tests of what a replacement may change: every kind of property that is not a text field
  stays as it was, and a replacement changes the pairs it names and nothing else, through the API and
  through the selection of the jContent app (pages, sort, filters, language, select all). Each suite
  compares every value of its site before and after, in both workspaces and languages (Jahia/search-and-replace-jcontent#48).
- Tests of the counts and characters of a replacement: every count the jContent app shows, from the
  selection across pages to the result chips, agrees with the values written; apostrophes and accents
  are written as typed in plain and rich text; a case-only replacement, whole words, the editor's own
  lock and a lock taken during the dialog, the greyed row of a missing link, and links to a page, a
  document and a content item are each checked end to end (Jahia/search-and-replace-jcontent#99).
- Tests of the case of the replacement: unit tests of each rule of Keep original case, and functional
  tests that run a replacement with each option, with Match case on and off, in plain and rich text, and
  read the stored values back (Jahia/search-and-replace-jcontent#114).
- These suites wait until the publication of their site has ended, so they pass on their first run
  after a deploy. The build workflow checks the types of the Cypress tests, in a job beside the build
  (Jahia/search-and-replace-jcontent#61).
- The build workflow runs the Cypress suite after the build, on the public `jahia/jahia-ee:8.2.3.7`
  image with the jar of the build; `tests/ci/provision.sh` installs the modules the suite needs.

- The repository moved to the Jahia organisation as `Jahia/search-and-replace-jcontent` (the pom's `scm`
  points there); the module id stays `search-and-replace`.
- MIT `LICENSE` file at the root of the repository (the pom only declared the license in a header).
- The bundle description (pom `<description>`, shown by the module manager and the Store) describes the
  jContent app and its rules; 1.1.0 still described a Content Editor tool and recursive matching.
- `package.json` follows the pom version (2.0.0-SNAPSHOT): `release:prepare` bumps the pom only, so the
  1.1.0 jar carried `"version": "1.1.0-SNAPSHOT"` in `javascript/apps/package.json`.

### Breaking

- The module requires Jahia 8.2.2.0 or later, instead of 8.2.0.0: the oldest Jahia version that still
  receives module updates. `package.json` declares it as `jahia.required-version`.
- `searchNodes` takes `wordMatch` instead of `deepSearch` and `wholeWord`. `previewReplace`,
  `previewReplaceSummary` and `replaceInNodes` take it instead of `wholeWord`. A call that sends
  `deepSearch` or `wholeWord` fails validation. A call that sends no `wordMatch` matches whole words:
  `searchNodes` found the term through its root in the index, and the preview and the replacement
  changed hits inside longer words (Jahia/search-and-replace-jcontent#106). A `REGEX` call that
  changes a match inside a longer word sends `PART_OF_WORD`.
- `nodeTypeProperties` takes a `siteKey`, as `nodeTypes` does, and requires the searchAndReplace
  permission on that site, as the other fields do. A call without `siteKey` fails validation.

## 1.1.0 (2026-10-25)

### Security

- Every field runs with the calling user's session instead of a system session: search returns only
  readable nodes, and a replacement fails on nodes the user may not change.
- New `searchAndReplace` permission, declared under `site-admin` (held by site administrators), required
  on the site by every field that takes a site key. The jContent app is shown only to users holding it.
- Rich text shown in the results and the preview is sanitized with DOMPurify 3.4.16 and an allowlist
  (formatting tags only, no attribute but the highlight's class). The previous blocklist kept
  `xlink:href="javascript:"` inside SVG, `formaction`, `data:` URLs and `style` from an editor's content.
- `replaceInNodes` is no longer reachable from `Query`: reads are on `Query.searchAndReplace`, the write on
  `Mutation.searchAndReplace` only.

### Changed

- A replacement covers the selected node and its content down to the next page, main resource or folder:
  selecting a page no longer rewrites its sub-pages. Search rows list the same scope.
- Only text fields are replaced (small text, text area, rich text; no choicelists, no system properties
  except `jcr:title` and `jcr:description`). URLs, tags and segment definitions are left untouched.
- Rich text: only the text between tags is replaced; links, attributes, comments, scripts and styles are
  kept.
- The replace dialog always sends the list of properties the user ticked.
- `previewReplace` is now a query that takes the arguments of `replaceInNodes` (`siteKey`, `nodeUuids`,
  `language`, `searchMode`) and returns, per node, every change it would make or an `error`. The replace
  dialog shows this server preview (the client preview was case-sensitive and showed no change).
- A folder covers only its own properties: selecting a content folder no longer rewrites its items.
- Search goes through the full-text index only; the scan of every node runs with `deepSearch` (the
  "Also find parts of words" box). `limit` defaults to 200 (maximum 1000), `offset` added.
- A match is replaceable only when the replacement would change it (other accents, split words: read-only).
- Each node is saved on its own: a failure discards that node's changes and keeps the others;
  `unchangedNodes` lists the nodes with nothing to replace. At most 200 nodes per call. One audit line
  per replacement.
- A regular expression runs for at most 2 seconds per value.
- Argument errors are returned with their message instead of "Internal Server Error(s)".
- The replace dialog reuses the search rows instead of running the search again, and says "Nothing was
  replaced" instead of "Replace failed" when nothing matched; selection is cleared on language change.

### Interface

- The panel follows jContent's layout: `LayoutContent` with a `Header` (title and actions), the content in
  cards at the full width of the panel (no `max-width`).
- Results in a Moonstone `DataTable`: built-in selection with select-all, pagination (25 to 200 rows per
  page), the matching properties in their row with "Show all", names clamped to two lines, the content
  type's display name instead of its technical name, rows that grow with their content.
- The replace dialog is a Moonstone `Modal` (Escape, focus kept inside, portal).
- Matches the replacement does not change are shown apart and muted, with the reason
  (`notReplaceableReason`: not a text field, or different spelling), below the replaceable ones; an item
  with nothing replaceable cannot be selected; the dialog lists them under "Not updated", without a
  checkbox.
- Wording for editors ("items", "content type") instead of "nodes"; one key per singular and plural;
  section headings, labels on the search field and the language list, alerts and statuses announced.

### Build

- Moonstone 2.20.3, the version jContent 3.7.1 and 3.8 run (was 2.17.5).
- frontend-maven-plugin 2.0.1 with Node 22.21.0 and Yarn 1.22.22; JDK 17 to build (classes still target
  Java 11); `mise.toml` pins JDK 17, Maven 3.8 and Node 22.
- Jahia's archive repositories declared (fresh CI runners cannot resolve the 8.2 parent without them).
- Babel targets the default browser list instead of IE 10 and Safari 7.
- GitHub Actions workflow `build.yml`: build and unit tests on every pull request and push to `main`,
  toolchain from `mise.toml` (JDK 17, Maven 3.8), bundle kept as an artifact.
- Removed `tmp/`, `schema.graphql` and the three stub documents; added `.agents/` (architecture,
  decisions, testing).

### Breaking

- Callers of the API need the `searchAndReplace` permission on the site.
- `previewReplace` moved from `Mutation` to `Query`, takes `nodeUuids` and returns a list.
- `searchNodes` returns at most 200 rows unless `limit` says otherwise (1000 at most), and no longer scans
  the site without `deepSearch: true`.
- `replaceInNodes` refuses more than 200 nodes.
