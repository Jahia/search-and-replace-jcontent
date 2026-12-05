# Performance report

This report gives a reference run of the performance test of
[Jahia/search-and-replace-jcontent#19](https://github.com/Jahia/search-and-replace-jcontent/issues/19), and
the verdict on each limit of the module. Run the test again before a release, and compare its report
with this one:

```bash
JAHIA_URL=http://localhost:8080 SUPER_USER_PASSWORD=<password> node tests/performance/run.mjs
```

## Verdict on the limits

Every limit holds, except `MAX_SCAN_CANDIDATES`. The proposals below are for a decision.

| Limit | Value | Measure on 10,000 news | Verdict |
| --- | --- | --- | --- |
| Results of a search in the UI (`SEARCH_RESULT_LIMIT`, `DEFAULT_LIMIT`) | 200 items | A search of a frequent term answers in 0.25 s, with 278 KB. | Holds. |
| `MAX_LIMIT` of `searchNodes` | 1,000 items | A search of 1,000 items answers in 0.9 s, with 1.4 MB, and allocates 1.1 GB. | Holds. |
| `MAX_REFERENCE_TARGETS`, `MAX_TARGET_HITS` | 1,000 targets, 5,000 hits | With a path filter, a frequent term reads 5,000 hits of the site and the references of 1,000 of them. The search answers in 0.55 s, and says `truncated`. | Holds. |
| `MAX_NODES_PER_REPLACE`, `MAX_PROPERTIES_PER_REPLACE` | 200 items, 2,000 properties | A replacement in 200 items and 400 properties takes 7.1 s, about 36 ms per item. | Holds. |
| The same limits for `previewReplace` | 200 items, 2,000 properties | A preview of 200 items answers in 0.13 s, and a page of 20 items in 25 ms. | Holds. |
| `MAX_SCAN_CANDIDATES` | 250,000 hits or nodes | A search reads about 1,100 to 1,400 hits or nodes per second. At the limit, one search would run for 180 to 230 s. | Does not hold. |
| `TextReplacer` timeout | 2 s per value | The test sends no regular expression. | Not measured. |
| Term, path, filter lengths | 512, 2,048, 500, 100 | These limits bound the input, and the input costs nothing to measure. | Not measured. |

### `MAX_SCAN_CANDIDATES`

The search reads hits until it has 200 items or no hit is left. `MAX_SCAN_CANDIDATES` is the only
bound on that loop. Three cases read many hits on 10,000 news:

- "Also find parts of words" reads every node of the site when the index finds nothing. The site has
  40,161 nodes, and the scan takes 29.7 s, over its budget of 15 s, and allocates 17.4 GB.
- Match case reads every hit of the index when few hits match the case. "NORTHWIND" has about 9,000
  hits and 100 matches, and the search takes 8.0 s, over the 2 s budget of a search.
- A filter that keeps few hits reads every hit too. "Modified before 2000" keeps nothing, and the
  search takes 1.4 s.

The time grows with the number of hits read. At 250,000 hits, the search runs longer than the timeout
of a usual proxy, and it allocates about 100 GB.

Proposal, for a decision:

- `MAX_SCAN_CANDIDATES` = 30,000. A search then stops after 21 to 27 s on this server, and sets
  `truncated`.
- Or a time budget of 15 s for the loop, with the same `truncated` flag. A time budget follows the
  speed of the server, but a run on a slow server returns fewer results.
- Either way, Match case stays slow on a large site. A cheaper check of the case before the
  normalisation of each value would cut the cost per hit. That change is a separate issue.

## Setup

- Date: 2026-12-05. Module: the branch `fix/review-blocking` of romain-pm/search-and-replace-jcontent,
  built on 2026-12-05, with the search of reference rows and its bounds, and the summary of the
  selection of
  [Jahia/search-and-replace-jcontent#63](https://github.com/Jahia/search-and-replace-jcontent/issues/63).
- Jahia 8.2.4.0-SNAPSHOT (build `b2422e8`), jContent 3.9.1-SNAPSHOT, Java 17.0.21 with G1, heap of
  3 GB in a container of 5 GB. The Docker VM had 18 processors and ran 6 other labs.
- Site `snr-perf`: 10,000 news in English and French, in 100 folders of 100 news, with 40,161 nodes in
  all. Each news has a vanity URL per language. The generation took 216 s for 7,000 news.
- Each case had one warm-up call, then 5 measured calls, or 3 for a scan of the site. The time is the
  median, to the last byte of the answer, as an editor with the role `site-administrator`.

## Results

| Case | Time (ms) | Range (ms) | Budget | Items | Rows | Answer (KB) | Allocated (MB) | GC | JCR queries | Session reads | Bundle reads |
| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| search-frequent | 246 | 218–355 | 2,000: within | 200+ | 400 | 278 | 248 | 0 | 1 | 27,869 | 0 |
| search-frequent-fr | 241 | 226–317 | 2,000: within | 200+ | 400 | 300 | 249 | 0 | 1 | 27,969 | 0 |
| search-rare | 122 | 107–151 | 2,000: within | 100 | 100 | 126 | 110 | 0 | 1 | 14,347 | 0 |
| search-match-case | 8,003 | 6,700–8,862 | 2,000: **over** | 100 | 100 | 126 | 6,119 | 4 (201 ms) | 1 | 1,208,554 | 258,288 |
| search-limit-1000 | 919 | 670–1,130 | 2,000: within | 1,000+ | 2,000 | 1,363 | 1,125 | 1 (23 ms) | 1 | 135,123 | 8,222 |
| search-filter-type | 211 | 182–380 | 2,000: within | 200+ | 400 | 278 | 248 | 0 | 1 | 27,869 | 0 |
| search-filter-path | 551 | 496–697 | 2,000: within | 90+ | 180 | 122 | 424 | 0 | 2 | 46,432 | 0 |
| search-filter-date | 1,449 | 1,230–2,696 | 2,000: within | 0+ | 0 | 0 | 1,062 | 1 (38 ms) | 1 | 352,158 | 22,488 |
| search-parts-frequent | 529 | 489–736 | 15,000: within | 200+ | 400 | 272 | 385 | 0 | 2 | 32,334 | 0 |
| search-parts-rare | 29,726 | 14,283–30,702 | 15,000: **over** | 100 | 100 | 126 | 17,410 | 10 (1,126 ms) | 2 | 3,547,599 | 739,223 |
| search-concurrent | 777 | 583–828 | 4,000: within | 1,000 | 2,000 | 1,391 | 1,236 | 1 (24 ms) | 5 | 139,345 | 12 |
| preview-all | 126 | 93–373 | 10,000: within | 200 | 400 | 350 | 76 | 0 | 0 | 3,527 | 0 |
| preview-page | 25 | 19–28 | 2,000: within | 20 | 40 | 36 | 9 | 0 | 0 | 567 | 0 |
| preview-summary | 24 | 18–55 | 2,000: within | 200 | 400 | 0 | 21 | 0 | 0 | 3,527 | 0 |
| replace | 7,108 | 5,071–7,566 | 10,000: within | 200 | 400 | 8 | 2,189 | 1 (35 ms) | 0 | 129,054 | 28,954 |

The cases, in the order of the run:

- `search-frequent`: "northwind", which 90 % of the news hold, and `search-frequent-fr`, the same
  search in French.
- `search-rare`: "zephyrine", which 1 % of the news hold.
- `search-match-case`: "NORTHWIND" with Match case. The index finds 90 % of the news, and 1 % hold the
  term in upper case.
- `search-limit-1000`: "northwind" with `limit: 1000`, the largest limit of the API.
- `search-filter-type`, `search-filter-path`, `search-filter-date`: "northwind" with a filter on the
  type News, on one folder of 100 news, and on a date before 2000.
- `search-parts-frequent` and `search-parts-rare`: "orthwin" and "ephyrin" with "Also find parts of
  words". The first scan stops at 200 items, and the second reads the whole site.
- `search-concurrent`: 5 editors search "northwind" at the same time. The time is that of the last
  answer.
- `preview-all` and `preview-page`: the preview of the 200 items that a search selects, then of the
  first 20 of them. The paged preview sends 20 items per page by default.
- `preview-summary`: the summary of the preview of the 200 items, which the UI sends with each Preview.
  It ran alone, with `--only preview-summary --runs 20`, on the same site after the other cases: at
  `36435b0`, then with the summary that counts without building the new values. The numbers stayed the
  same, and the median went from 42 ms to 24 ms, with 22 MB then 21 MB allocated. The 3,527 session
  reads of the 200 items cost more than the 298,224 characters of the values no longer built.
- From `7519df7` on, a search answer lacks `totalCount`, `created` and `parentPath`, and a preview answer
  holds `occurrences`: their sizes differ a little from the table.
- `replace`: the replacement of "northwind" with "southwind" in the 200 items, then back. Each way
  is one measure, and the site ends as it started.

## How to read the measures

- Items are content items, and `+` means that the search stopped at its limit. Rows are properties,
  one row each in the UI.
- Each server measure covers the window of one call, minus the window of an empty step. An empty
  step costs 3 MB of allocation and 558 session reads, the cost of the probes.
- Compare the session reads and the allocations first. A run of the same cases on `4002b85` had the
  same reads and allocations within 2 %. Its times differed by up to 50 %, because the times follow
  the load of the Docker VM. The run of 2026-12-04, on `d6e0ab3`, before the reference rows, read
  2,000 items fewer for a search of 200 items. Its times differed from these by up to 60 %, with the
  load of the VM.
- Allocated: the bytes that all threads of the JVM allocated. GC: the garbage collections in the
  window, and their time.
- JCR queries: the queries that Jackrabbit ran on the site. Session reads: the item reads of JCR
  sessions. Bundle reads: the nodes that Jackrabbit read from the database, past its bundle cache.
- The budgets are proposals, set in `lib/cases.mjs`:
  - 2 s for a search or a page of the preview;
  - 4 s for 5 searches at once;
  - 10 s for a batch of 200 items;
  - 15 s for a scan that the editor asks for.

## Other findings

- The search reads about 135 JCR items and allocates 0.6 to 1.2 MB for each hit. The cost comes from
  the check of each string property, which normalises the value four ways, and from the check of
  the system name and title of each hit, which a reference row may point to.
- A path filter runs a second query, over the whole site, for the items that a reference may point
  to. On a frequent term it reads 35,000 more JCR items than the search of the folder alone, and the
  bounds stop it at 0.55 s, with `truncated`.
- No step keeps memory. The live heap was lower after the cases than before them. The live heap is
  the heap after a full garbage collection, and it was 1,455 MB after this run.
- Five searches at once take 0.8 s, so a few editors do not slow each other down on this server.
- The preview costs little on the server: 0.13 s for 200 items, and 25 ms for a page of 20 items.
  The paged preview helps the editor read the changes, and it changes almost nothing for the server.
- The generation stopped once at 3,000 news, because the kernel stopped the Jahia container of 4 GB.
  The run above used a container of 5 GB with the same heap of 3 GB.
