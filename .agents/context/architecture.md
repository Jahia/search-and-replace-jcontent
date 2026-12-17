# Architecture and decisions

## Pieces

- `graphql/SearchAndReplaceQueryExtension` and `SearchAndReplaceMutationExtension`: `Query.searchAndReplace`
  returns `SearchAndReplaceQueries` (search, preview, node types), `Mutation.searchAndReplace` returns
  `SearchAndReplaceMutations` (`replaceInNodes`). Never one class for both roots: its writes would be
  reachable from `Query`.
- `graphql/SiteAccess`: the caller's session (`default` workspace, the selected language) and the
  `searchAndReplace` permission check on the site node. Refusals are `BaseGqlClientException` with
  no error type (no graphql-java import; a message GraphQL does not hide).
- `graphql/InputValidation`: allow-lists for the site key, language, property names and content types;
  the path filter must start with the site path and holds no empty, `.` or `..` segment; limits (200
  items by default, 1000 max, 200 items and 2000 properties per replacement).
- `service/TextFields`, `TextReplacer`, `ReplaceEngine`: the rules below, shared by search (the
  `replaceable` flag), preview and replace.
- `src/main/import/permissions.xml`: `searchAndReplace` under `site-admin`.
- UI: `AdminPanel` (permission and module gate, `key={siteKey}`), `SearchAndReplace` (LayoutContent +
  Header + cards), `FilterBar` (the filters, on the CollectionBar of `vendor/moonstone/`), `ResultsTable`
  (Moonstone DataTable and Pagination, one row per matching property from `utils/rows.utils.ts`, sorted
  and paged on the client, the columns of `utils/columns.utils.ts` that show), `ColumnChooser` (the
  Columns button and its menu), `SelectionLine` (the line above the table, its rules in
  `utils/selection.utils.ts`), `ReplaceModal` (Moonstone Modal: the terms card above the
  preview card, server preview of the selected properties, one folded `PreviewItem` per item, one page
  of items at a time), `PreviewItem` (the
  header of an item: name, type badge, summary and path; its own header because Moonstone's
  `Collapsible` takes a string label only), `ResultSidePanel` (jContent's `ContentSidePanel`, opened by a path in
  `state.jcontent.sidePanelSelection`).
- `rowActions/RowActions.register.tsx`: the menu of a result row, registered in the `@jahia/ui-extender`
  registry from jContent's `menuAction`, with jContent's `edit` and `editPage` and two actions of the
  module. A copy of a jContent action drops its `targets`: composing arrays concatenates them, and the
  copy would show in jContent's own menus.
- `src/javascript/vendor/moonstone/`: a copy of the Moonstone `CollectionBar`, taken from
  browse-content-types. Its README names the source. Delete it once a Moonstone release has
  `CollectionBar`.

## Rules of a replacement

- **Who:** the caller's own session; the `searchAndReplace` permission on the site. Never a system
  session: the repository enforces ACLs, per-language write rights and locks on every node.
- **What:** the properties the editor selected, each named with the item that holds it
  (`nodeUuid`, `name`). Nothing else of the item, and nothing below it. A search row is one such pair;
  the search lists the properties of each item, never those of its children, and never a hidden one.
  A translation node is not an item: the language of the request decides which translation changes.
- **Text fields only:** non-protected `string` properties edited as small text, text area or rich text,
  with no value constraint, outside `jcr:`/`j:`/`wem:`/`rep:`/`mix:`/`nt:` (except `jcr:title` and
  `jcr:description`).
- **Rich text:** only the text between tags; the replacement is escaped as text. A `>` inside a quoted
  attribute value belongs to its tag, and a comment without its end runs to the end of the value. A match never starts or ends inside a character reference
  (`&#39;`, `&nbsp;`); it may hold a whole one, as the term `&` holds `&amp;`.
- **Links of a rich text:** a replacement never changes a link to a page or an image of the media library
  (`RichTextLinks`). A value with a link whose target no longer exists is refused, and a write that
  changes the placeholders of the stored value or their targets fails the item.
- **Language:** i18n fields in the selected language only. A field that is not translated holds one
  value for every language, so the replacement changes it in all of them: the preview marks it "All
  languages" (`sharedByAllLanguages`), and the Internationalized column of the results says "no (shared)".
- **Per item:** one save per item; a failure discards that item's changes and keeps the others.
- **Regular expressions:** at most 2 s per value and 10 s per call: the `ReplaceEngine.Request` of a call
  carries one `TextReplacer.RegexBudget` for all its values.
- **Length:** a replacement may at most double a value, or add 10,000 characters to a shorter one;
  past that the item fails and keeps its text (`TextReplacer.MAX_ADDED_CHARACTERS`).
- Nothing is published: the editor publishes as usual.

## Decisions

- 2026-10-25: P0 fixes of the review (system session, scope, text fields), then P1 (search cost,
  batches, preview), then P2 (Moonstone UI, wording, toolchain). See `CHANGELOG.md`.
- Search stays accent- and markup-insensitive while replace is not: such matches are shown read-only
  rather than replaced with a guess.
- The full scan of a site runs with Part of a word, and in Whole word only when the index finds no item.
- 2026-12-03: Match case (Jahia/search-and-replace-jcontent#16) is a `matchCase` flag of `searchNodes`,
  not a `searchMode`: the search still folds accents and markup and has no regular expression. The UI
  maps it to `EXACT_MATCH` for the preview and the replacement, so a row shown is a row replaced.
- 2026-12-03: the server applies every filter (Jahia/search-and-replace-jcontent#13); the UI no longer
  filters the rows it holds. The path filter bounds the query itself, so a narrow path also narrows the
  200 items.
- 2026-12-04: the filters apply at the next search (Jahia/search-and-replace-jcontent#59). The bar edits
  `filters`, and Search copies them to `appliedFilters`, the variables of the search query: a change of
  filter keeps the results and the selection.
- 2026-12-05: match case and deep search apply at the next search too (Jahia/search-and-replace-jcontent#75).
  The boxes edit `searchOptions`, and Search copies them to `appliedOptions`. The results table, the
  preview and the replacement read `appliedOptions.matchCase`, the case of the search that found the
  rows: a box checked since then changes no row shown into a row replaced otherwise. The line beside
  Search says "Click Search to apply the changes" while the options or the filters differ.
- 2026-12-05: whole words, the case of each hit and apostrophes (Jahia/search-and-replace-jcontent#88,
  #89, #86). `service/Words` says what a word character is (letter, mark, digit, underscore), for the
  search (`contains`) and for `TextReplacer`, which adds lookarounds on the sides where the term starts or
  ends with one: a candidate inside a word then hides no overlapping whole word. In rich text, a
  character reference for a letter (`&eacute;`) belongs to the word, and a tag ends it. `insideWord`
  compares the occurrences that a replacement changes with and without whole words, so it follows the
  rules of the replacement. `ReplacementCase` gives each hit the replacement in its case with
  `CASE_INSENSITIVE`: capitals, a capital first letter, else as typed, so a lower-case hit keeps the
  capital of a brand ("acme" to "Jahia"). A replacement equal to the term but for its case is written as
  typed: keeping the case of each hit would change nothing. The search folds the typographic apostrophes
  into the straight one, as it folds accents, and the index query adds the straight and the typographic
  spellings: on Jahia 8.2, `"Durin's"` found both apostrophes and `"Durin’s"` only its own. The
  replacement does not fold them, so the other apostrophe is a `DIFFERENT_SPELLING` row.
- 2026-12-07: one list of how the term matches the words replaces the Whole word and the "Also find parts
  of words" boxes (Jahia/search-and-replace-jcontent#106). The developer's rule: the editor must know what
  the search looked for, so each value finds exactly what its name says. `wordMatch` is an enum argument,
  `WHOLE_WORD` by default, of the search, the preview and the replacement. Measured on Jahia 8.2: the
  index finds a word by its root ("lux" finds "luxe"), skips common words ("the" finds nothing in
  English), and keeps a word after a straight-apostrophe elision as one word ("d'agence", "lorsqu'agence",
  "dell'agenzia"). Whole word therefore checks each hit with `Words`, adds the term after each elided word
  to the index query (about 1 ms on a lab; 5 to 65 ms on a test server whose query takes 30 to 90 ms),
  and scans when the index finds no item. A typo costs a scan. A scan whenever no hit stands as a whole
  word would only add a term inside an email address or a code ("name@luxe.com", "quoll-1"), which the
  index keeps as one word, so the scan waits for an empty index answer. Part of a word always scans.
- 2026-12-05: the content language applies at the next search too (Jahia/search-and-replace-jcontent#80).
  The list and jContent's switcher edit `selectedLanguage`, and Search copies it to `appliedLanguage`.
  The results table and the replace dialog read `appliedLanguage`, so a replacement writes the language
  of the rows shown. The path picker of the filter bar reads `selectedLanguage`, the language of the
  next search.
- 2026-12-04: one click on Search runs the search while a selector is open
  (Jahia/search-and-replace-jcontent#62). An open selector of the CollectionBar lays an overlay over
  the page, which takes the first click outside it, as Moonstone's menus do. `FilterBar` exports
  `useClickThroughSelectorOverlay`: a press and a release of the overlay over the Search button also
  click the button. The fix stays in the module, so the vendored copy keeps the code of Moonstone. The
  line "Click Search to apply the filters" shows only while Search can run.
- 2026-12-03: one row per matching property (Jahia/search-and-replace-jcontent#15). The preview and
  the replacement take pairs of item and property, and the walk down to the next page, main resource
  or folder is gone: a match in a page's area is a row of its area content. The search limit still
  counts items, so a search can show more rows than items. Hidden properties, such as `j:fullpath`,
  are left out of the search, since every item would add a row for them; the system name has a match of
  its own, named `j:nodename`.
- 2026-12-04: the search lists every place the term appears, also those a replacement does not change
  (Jahia/search-and-replace-jcontent#41). The system name of an item is a row of its own, named
  `j:nodename` and read from the item's name, so a parent's name, which only `j:fullpath` holds, adds no
  row to its children. A reference or weak reference to an item of a site whose system name or title holds
  the term is a row, with that item's title and path. The index holds no text of the referenced item, so
  after the hits the search asks each hit whose name or title holds the term for its references, and adds
  the referring items of the scope. With a path filter, these targets come from a second query over the
  whole site: the filter bounds the rows, not what they point to. A link in a rich text
  (`jnt:referenceInField`) belongs to its item and gives no row.
- 2026-12-05: the reference rows have their own bounds (blind review of the rework). Each target costs two
  reference lookups, and a frequent term in the titles of 9,000 news took the search from 1.2 s to 5.4 s
  on the performance site. The search reads the references of at most 1,000 targets
  (`MAX_REFERENCE_TARGETS`), and the query over the whole site of a path filter reads at most 5,000 hits
  (`MAX_TARGET_HITS`), outside the scan budget of the hits; past either bound, `truncated` is true. Each
  target also counts in the scan budget.
- 2026-12-04: the actions of a row sit in a three-dots menu (Jahia/search-and-replace-jcontent#14):
  exactly Edit, Open parent in jContent and Open in side panel, not jContent's whole content menu.
  Edit opens in the language of the search, where the match is. The parent opens in a new tab, so the
  search stays. The side panel is jContent's own, from `@jahia/jcontent` (3.8.0 and later).
- 2026-12-04: an eye on the row opens the side panel in one click (Jahia/search-and-replace-jcontent#55),
  as jContent's lists show `visibleContentItemActions`: a ghost big icon button with a tooltip. It is
  transparent, not hidden with `visibility` as in jContent: a hidden eye stops being focusable as Tab
  leaves the checkbox, and the focus falls to the page. It also shows on `:focus-visible` within the row
  and on the previewed row: the row whose eye or menu opened the panel, not every row of its item. It is a plain Moonstone `Button` in a `Tooltip`, not a `DisplayAction`:
  jContent exports no renderer with a tooltip. The menu entry stays, for touch screens. Rows keep
  `flex-wrap: nowrap`, as jContent's do: Moonstone wraps them, and the table narrowed by the side panel
  put the actions under the row.
- 2026-12-04: the side panel splits the results only, below the search card, which keeps the whole
  width. `ContentSidePanel` sets its width as a flex item of a row, so it sits in a row with the results
  card; its wrapper is `display: contents`. The page still scrolls as one: the panel is sticky, and takes
  `100cqh` of the scroll area of `LayoutContent`, a size container. The results card is a stacking context, so the sticky
  header of the DataTable stays under the panel. In a window too narrow for 600 px, the panel gives way,
  so its close button stays in view; the results keep half of the row (Jahia/search-and-replace-jcontent#104). Full screen hides both cards, kept mounted so the table keeps its
  sort and page, and the panel fills the area under the header.
- 2026-12-04: one replace dialog, the terms above the preview (Jahia/search-and-replace-jcontent#53).
  Replace sends the replacement term of the preview shown, and stays disabled while the field holds
  another term, so the editor cannot replace a term they did not preview. A page of the preview keeps
  that term too.
- 2026-12-04: the preview pages by item on the client (Jahia/search-and-replace-jcontent#20). The dialog
  sends `previewReplace` the pairs of the items of the page shown, so the server computes that page only
  and the API keeps no `limit` or `offset`. The replacement sends every pair. With more than one page,
  a page with no change leaves the replacement possible: it says nothing of the other pages.
- 2026-12-04: the server counts the occurrences (Jahia/search-and-replace-jcontent#63). `TextReplacer`
  counts the matches it changes, so a count follows the rules of the replacement: case, the text of
  rich text only. A match whose replacement equals it, such as "Acme" when "acme" becomes "Acme", does
  not count. A count in the browser would have to repeat those rules. The summary of the whole
  selection is its own field, `previewReplaceSummary`, which the dialog calls once per preview: the
  pages of the preview keep asking `previewReplace` for their own items only.
- 2026-12-05: a replacement keeps the links and images of a rich text (Jahia/search-and-replace-jcontent#69).
  Jahia stores each one as a placeholder (`##ref:link1##`) and a `j:referenceInField` child that names the
  target. Read through the API, the placeholder becomes the path of the target, `#` or `/missing-image.png`
  when the target no longer exists, and a save parses the links of the new value again. Jahia resolves
  a link with its own rights, so a target the editor may not read still resolves: only a deleted target
  reads as missing. The module refuses such a value (search reason `MISSING_LINK_TARGET`, preview error,
  failed item) rather than writing the stored form: written back through the API, a placeholder loses its
  child too, and a write past the API would skip Jahia's interceptors. As defence in depth, the
  `setProperty` of each replacement is followed by a comparison of the placeholders of the stored value
  and their targets, in their order: Jahia updates both as the value is set, before the save, so any
  change of a link fails the item. A sorted list of targets would miss a link added or moved to a page
  the text already links to: Jahia gives two links to one page a single child.
- 2026-12-05: a match never splits a character reference (Jahia/search-and-replace-jcontent#70).
  `TextReplacer` still matches on the HTML text, and skips a match that starts or ends inside a reference.
  Splitting the text on references instead would stop the term `&`, escaped as `&amp;`, from matching the
  `&amp;` an editor's "&" is stored as. A skipped match leaves the matcher at its end, so a match that
  would start inside it is not looked for: no realistic term overlaps a reference that way.
- 2026-12-05: the preview marks a field that is not translated, on the field and in the header of its
  item, so a folded item shows it (Jahia/search-and-replace-jcontent#81). The UI hides the mark on a site
  with one language, where every field shows in that language only. The results table says it for each
  row in its Internationalized column, "yes (i18n)" or "no (shared)", on every site: a column does not
  hide, and the system name counts as shared. A property with no definition counts as shared when it is
  stored on the item itself, and as translated when it is stored on a translation node.
- 2026-12-05: the publication status filter (Jahia/search-and-replace-jcontent#93) reads the status jContent
  shows on a row of its lists: `jmix:markedForDeletion` first, since a never published item marked for
  deletion reads `NOT_PUBLISHED` and jContent shows it marked for deletion, then the aggregated
  publication info of the item alone (`ComplexPublicationService`, no sub-nodes, no references), as
  graphql-dxm-provider's `aggregatedPublicationInfo` gives jContent. It is read last, for an item with a
  match only: on 450 results it added about 0.03 s to a 0.2 s search on a local Jahia.
- 2026-12-06: the results show that status in a Current status column (Jahia/search-and-replace-jcontent#102).
  The search reads it once for every item with a match, filter or not, and gives it as `publicationStatus`;
  450 results took 0.17 s on a local Jahia. The column takes the width of its longest label, per UI
  language, because a DataTable column takes a fixed width: Name, Path and Match give up the room, as the
  developer chose over an icon-only badge (layout A of the issue).
- 2026-12-06: each column keeps a minimum width, and the table scrolls sideways below it
  (Jahia/search-and-replace-jcontent#104). The short columns take the width of their header with its sort
  arrow; Name, Path and Match keep their 0.32, 0.28 and 0.40 shares of 525 px, about 20 characters of a
  name. Their width is a `max()` of that minimum and their share of `100cqw`, the width of the box of the
  table (a container), not of the rows that overflow it. A box with `overflow` becomes the scroller of the
  sticky header, so `ResultsTable` makes it scroll only when it is narrower than the minimum (a
  `ResizeObserver` sets `data-snr-scroll-mode`): wide enough, the header still sticks to the page. When
  it scrolls, the box takes the height in view minus the pagination, as jContent's list does, so its
  header and scrollbar stay in view; a scroll padding keeps a row that the browser scrolls into view
  under the sticky header. Nothing is pinned on the left, as in jContent. The actions are pinned on the
  right (`position: sticky`, row colour inherited from the `tr`, a class of the table: Chromium 118 did
  not restyle the cells when an attribute of the box, a container, changed) while the rest of the box
  still shows the widest column (302 px), so the eye stays reachable; the box then keeps a scroll padding of
  their width, so a cell that the browser scrolls into view, for the focus or a find, stops left of them. Beside the side panel, the results
  card keeps half of the row: at 880 px the panel gives way to 222 px rather than leave the table no room.
- 2026-12-07: the Lock and Work in progress columns and filters, and the Created column
  (Jahia/search-and-replace-jcontent#108). The lock is the one `ItemLocks` reads before a replacement:
  Jahia's `checkLock()` in the session of the search decides `LOCKED`, and the `j:lockTypes` entries of the
  item and of its translation in the language of the search give the kind and the owners. A user lock that
  the user holds reads `LOCKED_BY_ME`, and a deletion lock reads `LOCKED` even for the user who marked the
  item, since `checkLock()` refuses it. A workflow lock names no owner. Work in progress reads
  `j:workInProgressStatus` and `j:workInProgressLanguages`; the older `j:workInProgress` boolean is not read
  (not tested). The search reads both for every item with a match, then applies the filters in the order
  work in progress, lock, publication status, so the publication info, the costliest read (#93), comes
  last. Their cost on many results is not measured. Created is the existing `created` field: a translation
  holds no `jcr:created` on Jahia 8.2, so it shows the item's. With every column shown, the table needs
  1873 px (1921 px in French), more than a window 1920 px wide gives it.
- 2026-12-07: the editor chooses the columns, and the Path cell shows the end of the path
  (Jahia/search-and-replace-jcontent#110). jContent 3.9 has no column chooser to copy, and Moonstone's
  DataTable no column visibility, so `ColumnChooser` is the vendored Button and Moonstone's `Menu`, drawn
  as `CustomDropdown` draws its button: `CustomDropdown` adds a search field from 8 items and caps its
  height. `ResultsTable` hands DataTable the shown columns only. `useShownColumns` stores the columns the
  editor changed, not the list of the shown ones, in local storage (`search-and-replace-columns`), as
  jContent keeps its view mode there, so a column that a later version adds takes its default. Only the
  shown columns count in the widths: Name, Path and Match share `100cqw` minus the short columns that
  show, in proportion to their minimums (168, 280 and 210 px), and the actions pin while the box shows
  the widest of them. The Path cell is right to left around a text that is left to right and isolated:
  the ellipsis falls on the start of the path, a path that fits starts at the left edge, and the scroll of
  the cell starts at the end. Moonstone's `isScrollable` scrolls it on hover, as Match.
- 2026-12-07: one header line for the results (Jahia/search-and-replace-jcontent#112): the heading and
  the selection badge flow as text, so the badge follows the last word of a heading that wraps, and a
  space rather than a margin separates them, so a badge that starts a line starts at the edge of the card.
  The buttons are a flex item with its own wrap: they keep to the right end of the line, go to the next
  line when the title needs the room, and wrap one under the other in a card narrower than both.
- 2026-12-07: the case of the replacement is the editor's choice (Jahia/search-and-replace-jcontent#114).
  The developer's rule: the editor must see what the replacement does to the case. `replacementCase` is
  an enum argument, `AS_TYPED` by default, as 1.1.0 wrote; `KEEP_ORIGINAL` is the case of each hit of #89,
  now asked for. A lower-case hit writes the replacement in lower case ("Elves" for "dwarves" writes
  "elves"), so #89's rule that kept the capital of a brand is gone. A hit with a capital first letter
  capitalises the first letter only, so "Wood Elves" keeps its inner capital. The choice is a Moonstone
  `Dropdown` with the size and look of the Whole word one (the developer's choice over radio buttons).
  `caseChoiceOf` derives it from Match case and the replacement: Match case greys the dropdown out, a
  case-only replacement greys out the Keep original case item, and the editor's choice comes back once
  the replacement changes. The preview
  keeps the case it was built with and Replace sends that case, so a replacement writes what the preview
  showed.
- 2026-12-05: a selection line says what the selection holds beyond the page, and selects every result
  (Jahia/search-and-replace-jcontent#95). Its rules are `selectionLineOf`: the first that matches wins,
  and only the rows that can be replaced count. The header checkbox shows the page shown: Moonstone's
  DataTable draws it from TanStack's state of the rows it holds and takes no prop for it, so `ResultsTable`
  gives it the selected rows of the page only, and merges its answer with the rows of the other pages.
  TanStack shows a dash while it holds fewer keys than the table has rows, greyed rows included: once every
  row of the page that can be replaced is selected, keys that name no row make up the count. DataTable gives
  the header checkbox no name and cannot disable it, so an effect sets both on the element. The line is a
  status region kept in the page while empty, so a screen reader reads its first sentence. The Replace
  button of the dialog names the items of the summary, the items the replacement changes.
- 2026-10-25: the repository moved to the Jahia org as `Jahia/search-and-replace-jcontent`.
  `Jahia/search-and-replace` (private, 2014-2022) holds the legacy module
  `org.jahia.modules:search-and-replace`: same module id, so the two cannot run on one Jahia.
  Renaming this module's id would break installed sites (permission path, site activation): a
  product decision, not taken.
- Open: create a version before writing (team decision); Jahia's standard CI (chachalog, signed
  releases) and the release CI account's access (repo admin); `@Jahia/jahians` Maintain (org admin).
