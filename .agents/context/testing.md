# Build, deploy and test

## Build and deploy

```bash
mise install                      # JDK 17, Maven 3.8, Node 22
mvn clean install                 # lint, type check, UI unit tests, Vite, Java unit tests, bundle
yarn test                         # the UI unit tests alone (Vitest, src/javascript/**/*.test.ts)
curl -u root:<password> -F 'script=[{"installAndStartBundle":"search-and-replace-<version>.jar","forceUpdate":true}];type=application/json' \
  -F file=@target/search-and-replace-<version>.jar http://localhost:8080/modules/api/provisioning
```

Enable the module on a site (Site Settings or `j:installedModules`) to see the jContent app.

## Continuous integration

`.github/workflows/build.yml`: on every pull request (any base branch) and push to `main`, `jdx/mise-action`
installs `mise.toml`, the job fails unless Maven is 3.8, runs `mvn -B clean install` (lint, type check,
Vite, unit tests, bundle) and checks that the jar carries `remoteEntry.js`. A second job, beside the build,
runs `yarn typecheck` in `tests/`. The first run of a pull request has no Maven or Yarn cache and takes 15
to 20 minutes, a later run about one: the build job has 30.

A third job, `e2e`, runs after the build. It starts the public image `jahia/jahia-ee:8.2.3.7`, on its free
licence and with a root password generated for the run. `tests/ci/provision.sh` installs app-shell 4.0.0,
jContent 3.8.2 and `dx-base-demo-templates` with its dependencies from Jahia's public repository, then the
jar of the build, and checks that each bundle is active. The job then runs `yarn e2e:ci`. It uses no
secret, so it also runs on a pull request from a fork. On a failure it keeps the Cypress results, the
screenshots and the Jahia log as the `cypress-results` artifact. For example, to run the same provisioning
on a local container: `JAHIA_URL=http://localhost:8080 SUPER_USER_PASSWORD=<password> tests/ci/provision.sh target/search-and-replace-<version>.jar`.

## Cypress (`tests/`)

```bash
cd tests && yarn install
JAHIA_URL=http://localhost:8080 SUPER_USER_PASSWORD=<password> yarn e2e:ci
```

- `authorization.spec.ts`, `replace-scope.spec.ts`, `search-and-batch.spec.ts`: the API, run as the
  users they create; each refusal is asserted on the field's error path (past the API filter).
  `search-and-batch.spec.ts` also sends `wordMatch`, alone and with `matchCase`, and `replacementCase`,
  and reads the values written, in plain and rich text.
- `replace-special-characters.spec.ts`: a term and a replacement with a straight apostrophe, a
  typographic apostrophe or an accent are written as typed and read back, in plain and rich text. A
  typed apostrophe or accent against the character reference that the rich text editor stores
  (`&#39;`, `&rsquo;`, `&eacute;`) is a different spelling and is not replaced.
- `replace-locked-items.spec.ts`: the lock types as reasons, in the search, the preview, the summary
  and the replacement; an item the caller locked is refused with `LOCKED_BY_ME` and keeps its lock; in the jContent app
  (French), a lock taken after the search shows at the preview, and a lock taken after the preview
  shows after Replace.
- `replace-text-fields.spec.ts`: each kind of property that is not a text field (system name, system
  property, list value, constraint, picker, colour, hidden, protected, residual, URL, number, date,
  Boolean, reference) holds the term, is named on its own, and stays as it was.
- `replace-selected-only.spec.ts`: a replacement changes the pairs it names, in the language of the
  request, and nothing else: another property, item, area content, sub-page, language or the live
  workspace.
- `replace-rich-text-links.spec.ts`: a rich text with a link to a page and an image of the media library,
  with a `>` in an attribute, keeps both after a replacement, and they open once published; a link to a
  page the editor may not read is kept too; a rich text whose link and image no longer exist is refused,
  as is a replacement that adds a link. Its image is the fixture `cypress/fixtures/snr-image.png`. In
  the jContent app, the row of the rich text with missing targets is greyed with its reason, and a
  replacement in a rich text that links to a page, a document (`cypress/fixtures/snr-document.pdf`)
  and a content item and shows an image keeps the four references.
- These three specs and `ui-replace-safety.spec.ts` read every value of their part of the site before and
  after, in both workspaces and languages, with `support/snapshot.ts`, and compare. All but
  `replace-rich-text-links.spec.ts` take their types from a test module that `support/testDefinitions.ts`
  builds in the browser and installs, `search-and-replace-test-definitions` (group `org.jahia.pm.modules`):
  each suite installs it and removes it.
- `publishAll` waits until no publication job is queued or running. `publishAndWaitJobEnding` of
  `@jahia/cypress` waits for a running job only: after a deploy the job waits its turn, then stamps
  `jcr:baseVersion` and `j:fullpath` while the first cases run.
- `search-word-match.spec.ts`: `lux`, `luxe`, `luxury` and `deluxe` in each `wordMatch`, whole words by
  default; `the`, which the index skips, and French `agence` after `d'` and `Lorsqu'`, as whole words; a
  term only inside a longer word; the path and content type filters of `PART_OF_WORD`; a preview and a
  replacement in each value, with the values written.
- `ui-flow.spec.ts`: the jContent flow. `ui-replace-safety.spec.ts`: the selection of the jContent app,
  across two pages and a sort, after a filter change and the next search, after a language change, and
  with the header checkbox, then
  the pairs the app sends and the values stored. Both take a back-office licence seat: on a trial
  licence with no seat left, Jahia answers 503 "License terms violation" (seats are held 60 minutes per
  session).
- `ui-shared-fields.spec.ts`: the Internationalized column says "yes (i18n)" or "no (shared)" for each
  result and sorts by it; Property, Internationalized, Content type, Current status and Modified show
  their values and headers whole, and Name, Path and Match keep their minimum, at 1600, 1440 and 1280 px;
  the preview marks "All languages" on a field that is
  not translated and on its folded item, on a site in English and French, and the replacement changes
  the field in French too; a site in English only shows no mark.
- `ui-select-every-result.spec.ts`: the selection line and the header checkbox over two pages of 25 rows,
  with greyed rows (system names), through a sort, a page size and a new search; the forms where every row
  can be replaced; a page with no row to replace; the Replace button before and after a preview, and
  Cancel; the strings in French; and a search cut at 200 items, its warning under the header line, all
  selected and replaced in one request.
  A system name with a digit, such as `quoll-1`, is one word for the index: a search for "quoll" misses it.
- `ui-counts.spec.ts`: every count the editor reads, each in its own unit, against what the replacement
  writes. 105 items with two matching properties, 3 system names and a locked item give 217 rows on
  three pages: the results heading, the chip, the selection line, the dialog heading, the preview
  totals and pages, the Replace button, the properties sent, the result chips and the stored values of
  both workspaces. A replacement that only changes the case is written as typed, and the row it leaves
  as it was is counted as Unchanged.
- `ui-filter-dropdown-spacing.spec.ts`: the gaps of the Content type and Publication status selectors,
  read on the drawn checkbox squares: 14 px between two items, and from the search field to the first
  item, before and after a search in the list.
- `ui-publication-status.spec.ts`: the publication status filter, with one item per status of jContent,
  a never published item marked for deletion, and an item changed in English only, read in English and
  in French; the Current status column with the badge, label and colour of each status, its sort, the
  whole badge in English and French at 1600, 1280 and 880 px, and a published item shown Modified after a
  Replace in the UI, as jContent's `aggregatedPublicationInfo` reads it.
- `ui-lock-wip.spec.ts`: the lock and the work in progress of items locked by the user, by another user,
  by a publication workflow and by a mark for deletion, and in work in progress for all content, for
  English, for French and for both, read by `searchNodes` and filtered on the server, alone and with the
  publication status filter; the Lock, Work in progress and Created columns, their chips, colours and
  tooltips in English and French, the work in progress read in the language of the search, their sort,
  and the whole chips at 1600, 1280 and 880 px; the two filters in the bar by default, their values,
  hints and chips in English and French, alone and with the Publication status filter.
- `ui-table-scroll.spec.ts`: the minimum width of each column in English and French, at 880 px with the
  side panel closed and open, at 1600 and 1280 px, the table that scrolls sideways while the page does
  not, the header above its columns on both edges, the layout of a 2560 px window (no scrollbar,
  header sticky to the page), the eye and the three dots pinned at the right edge of the box
  from its first paint, sort, eye, row menu, selection and pages while scrolled, and the width counted
  from the shown columns only.
- `ui-columns.spec.ts`: the Columns menu, the default columns and the two always shown, show and hide
  with the mouse and the keyboard, the choice kept across a new search and a reload, the sort back to
  Name when its column hides, and the Path cell of a deep and a short path at 880, 1280, 1600 and
  2560 px, side panel closed and open, scrolled to its start with the wheel, in English and French.
- `ui-results-header.spec.ts`: the header line of the results over two pages of 25 rows: the count, the
  badge right after it and the Columns and big Replace with… buttons on one line at 1600 and 1280 px,
  then wrapped inside the card at 880 px, and at 1600, 1280 and 880 px beside the side panel, in English
  and French; the badge count across pages, the selection line under the header line, and the Columns
  menu from its narrow place. Each window takes one assertion that lists every position.
- `ui-replacement-case.spec.ts`: the case dropdown of the replace dialog. Strictly apply case, Keep
  original case, Match case and a case-only replacement each run to the end in plain and rich text: the
  values of the preview, the `replacementCase` sent and the stored values. Also the dropdown under the
  replacement field, with the size and look of the Whole word dropdown, at 1440 and 400 px, one
  assertion per window, and the French labels and counts with no sentence that repeats the count. The
  Whole word dropdown stays in the page under the dialog, so the spec reads both.
- A spec that reads Created or Modified shows them first with `showColumns` of `support/ui.ts`: test
  isolation empties the local storage before each test, so each starts on the default columns.
- Fixture sites use `dx-base-demo-templates`; set `CYPRESS_SNR_TEMPLATE_SET` on an instance without it.

## Performance test (`tests/performance/`)

The [Tests section of the README](../../README.md#tests) gives the command and when to run it.

- The Jahia needs the module, the news module and the template set `dx-base-demo-templates` (an
  instance provisioned with Digitall has both), and the Groovy console of the tools area for root.
- The first run creates the site `snr-perf` with 10,000 news in English and French, in folders of 100;
  later runs reuse it, and a run cut short resumes it. The steps run as `snr-perf-editor`, site
  administrator of the site, whose password changes at each run.
- Each case: one warm-up call, then 5 calls (3 for a scan of the whole site). `probe.groovy` runs before
  and after each call and returns the bytes allocated by the JVM, the garbage collections, and
  Jackrabbit's counters: queries on the site, session reads, bundle reads. An empty step measures the
  probes' own cost, which the report subtracts.
- The report goes to `tests/performance/results/` (ignored by git), in Markdown and JSON. `--strict`
  exits 2 when a case is over its budget; `--help` lists the options.
- The replacement case changes 200 news, then puts them back.
- `tests/performance/REPORT.md` holds the reference run and the verdict on the limits.
- Traps: Jackrabbit resets its counters every second, so `probe.groovy` adds them up in a thread. A
  user that Groovy creates cannot log in until a later session sets its password again, so
  `setup-site.groovy` does it.

## Mutation check

`scripts/mutation/run-mutants.sh` disables each guard in turn, redeploys and expects its spec to fail
(`ONLY="name ..."` for some). It never relies on a jContent spec (`ui-*.spec.ts`). Wait until it has restored the
sources before committing: it patches Java files in place while it runs.

## Release

The channel is a tag and a GitHub release with the jar (never Nexus, never `release:perform`).

1. Every change reaches `main` through a pull request with the build green and the `jahia-security-scan`
   rules clean (`semgrep scan --config ../jahia-security-scan/tools/semgrep-harness/rules/jahia .`,
   excluding `node_modules`, `node`, `target` and `src/main/resources/javascript/apps`).
2. In that pull request, date the version's section in `CHANGELOG.md` and set `package.json` to the
   release version (`release:prepare` bumps the pom only).
3. On `main`: `mvn release:clean`, then `mvn -B release:prepare -DreleaseVersion=X.Y.Z
   -DdevelopmentVersion=X.Y.(Z+1)-SNAPSHOT -Dtag=search-and-replace-X.Y.Z -DskipTests` (pushes the two
   version commits and the tag). Then set `package.json` to the next snapshot through a pull request.
4. Build the jar in CI from the tag: `gh workflow run build.yml --ref search-and-replace-X.Y.Z`, then
   `gh run download <run id> -n search-and-replace-bundle`. Check the manifest: version X.Y.Z, no
   `Jahia-Source-Folders`.
5. `gh release create search-and-replace-X.Y.Z <jar> --notes-file <the CHANGELOG section>`.

