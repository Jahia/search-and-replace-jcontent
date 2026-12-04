# Performance report

This report gives a reference run of the performance test of
[Jahia/search-and-replace-jcontent#19](https://github.com/Jahia/search-and-replace-jcontent/issues/19), and
the verdict on each limit of the module. Run the test again before a release, and compare its report
with this one:

```bash
JAHIA_URL=http://localhost:8080 SUPER_USER_PASSWORD=<password> node tests/performance/run.mjs
```

## Verdict on the limits

Every limit holds, except `MAX_SCAN_CANDIDATES`. The proposals below are for a decision: this pull
request changes no limit.

| Limit | Value | Measure on 10,000 news | Verdict |
| --- | --- | --- | --- |
| Results of a search in the UI (`SEARCH_RESULT_LIMIT`, `DEFAULT_LIMIT`) | 200 items | A search of a frequent term answers in 0.3 s, with 278 KB. | Holds. |
| `MAX_LIMIT` of `searchNodes` | 1,000 items | A search of 1,000 items answers in 0.6 s, with 1.4 MB, and allocates 1.1 GB. | Holds. |
| `MAX_NODES_PER_REPLACE`, `MAX_PROPERTIES_PER_REPLACE` | 200 items, 2,000 properties | A replacement in 200 items and 400 properties takes 4.5 s, about 23 ms per item. | Holds. |
| The same limits for `previewReplace` | 200 items, 2,000 properties | A preview of 200 items answers in 47 ms, and a page of 20 items in 8 ms. | Holds. |
| `MAX_SCAN_CANDIDATES` | 250,000 hits or nodes | A search reads about 1,900 to 2,800 hits or nodes per second. At the limit, one search would run for 90 to 130 s. | Does not hold. |
| `TextReplacer` timeout | 2 s per value | The test sends no regular expression. | Not measured. |
| Term, path, filter lengths | 512, 2,048, 500, 100 | These limits bound the input, and the input costs nothing to measure. | Not measured. |

### `MAX_SCAN_CANDIDATES`

The search reads hits until it has 200 items or no hit is left. `MAX_SCAN_CANDIDATES` is the only
bound on that loop. Three cases read many hits on 10,000 news:

- "Also find parts of words" reads every node of the site when the index finds nothing. The site has
  40,161 nodes, and the scan takes 19.5 s, over its budget of 15 s, and allocates 16.6 GB.
- Match case reads every hit of the index when few hits match the case. "NORTHWIND" has about 9,000
  hits and 100 matches, and the search takes 4.7 s, over the 2 s budget of a search.
- A filter that keeps few hits reads every hit too. "Modified before 2000" keeps nothing, and the
  search takes 1.2 s.

The time grows with the number of hits read. At 250,000 hits, the search runs longer than the timeout
of a usual proxy, and it allocates about 100 GB.

Proposal, for a decision:

- `MAX_SCAN_CANDIDATES` = 30,000. A search then stops after 11 to 16 s on this server, and sets
  `truncated`.
- Or a time budget of 15 s for the loop, with the same `truncated` flag. A time budget follows the
  speed of the server, but a run on a slow server returns fewer results.
- Either way, Match case stays slow on a large site. A cheaper check of the case before the
  normalisation of each value would cut the cost per hit. That change is a separate issue.

## Setup

- Date: 2026-12-04. Module: `main` of romain-pm/search-and-replace-jcontent at `d6e0ab3`, with the
  paged preview of
  [Jahia/search-and-replace-jcontent#20](https://github.com/Jahia/search-and-replace-jcontent/issues/20),
  built on 2026-12-04.
- Jahia 8.2.4.0-SNAPSHOT (build `b2422e8`), jContent 3.9.1-SNAPSHOT, Java 17.0.21 with G1, heap of
  3 GB in a container of 5 GB. The Docker VM had 18 processors and ran 6 other labs.
- Site `snr-perf`: 10,000 news in English and French, in 100 folders of 100 news, with 40,161 nodes in
  all. Each news has a vanity URL per language. The generation took 216 s for 7,000 news.
- Each case had one warm-up call, then 5 measured calls, or 3 for a scan of the site. The time is the
  median, to the last byte of the answer, as an editor with the role `site-administrator`.

## Results

| Case | Time (ms) | Range (ms) | Budget | Items | Rows | Answer (KB) | Allocated (MB) | GC | JCR queries | Session reads | Bundle reads |
| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| search-frequent | 327 | 207–484 | 2,000: within | 200+ | 400 | 278 | 239 | 0 | 1 | 25,869 | 0 |
| search-frequent-fr | 313 | 223–398 | 2,000: within | 200+ | 400 | 300 | 240 | 0 | 1 | 25,969 | 0 |
| search-rare | 107 | 86–190 | 2,000: within | 100 | 100 | 126 | 105 | 0 | 1 | 13,347 | 0 |
| search-match-case | 4,701 | 4,582–5,471 | 2,000: **over** | 100 | 100 | 126 | 5,649 | 3 (68 ms) | 1 | 1,118,460 | 265,838 |
| search-limit-1000 | 617 | 536–698 | 2,000: within | 1,000+ | 2,000 | 1,363 | 1,080 | 1 (9 ms) | 1 | 125,123 | 9,466 |
| search-filter-type | 235 | 135–506 | 2,000: within | 200+ | 400 | 278 | 239 | 0 | 1 | 25,869 | 0 |
| search-filter-path | 215 | 174–343 | 2,000: within | 90 | 180 | 122 | 271 | 0 | 1 | 11,414 | 0 |
| search-filter-date | 1,201 | 840–1,517 | 2,000: within | 0 | 0 | 0 | 971 | 0 | 1 | 335,153 | 19,199 |
| search-parts-frequent | 416 | 394–468 | 15,000: within | 200+ | 400 | 272 | 368 | 0 | 2 | 28,747 | 0 |
| search-parts-rare | 19,514 | 14,355–21,846 | 15,000: **over** | 100 | 100 | 126 | 16,608 | 11 (588 ms) | 2 | 3,386,817 | 744,779 |
| search-concurrent | 301 | 297–330 | 4,000: within | 1,000 | 2,000 | 1,392 | 1,191 | 1 (12 ms) | 5 | 129,345 | 598 |
| preview-all | 47 | 40–61 | 10,000: within | 200 | 400 | 349 | 74 | 0 | 0 | 3,527 | 0 |
| preview-page | 8 | 7–8 | 2,000: within | 20 | 40 | 36 | 8 | 0 | 0 | 567 | 0 |
| replace | 4,522 | 3,875–7,639 | 10,000: within | 200 | 400 | 8 | 2,140 | 1 (18 ms) | 0 | 129,056 | 32,916 |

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
- `replace`: the replacement of "northwind" with "southwind" in the 200 items, then back. Each way
  is one measure, and the site ends as it started.

## How to read the measures

- Items are content items, and `+` means that the search stopped at its limit. Rows are properties,
  one row each in the UI.
- Each server measure covers the window of one call, minus the window of an empty step. An empty
  step costs 3 MB of allocation and 558 session reads, the cost of the probes.
- Compare the session reads and the allocations first. A run of the same cases on `4002b85` had the
  same reads and allocations within 2 %. Its times differed by up to 50 %, because the times follow
  the load of the Docker VM.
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

- The search reads about 125 JCR items and allocates 0.6 to 1.2 MB for each hit. The cost comes from
  the check of each string property, which normalises the value four ways.
- No step keeps memory. In both runs, the live heap was lower after the cases than before them. The
  live heap is the heap after a full garbage collection, and it was 944 MB after this run.
- Five searches at once take 0.3 s, so a few editors do not slow each other down on this server.
- The preview costs little on the server: 47 ms for 200 items, and 8 ms for a page of 20 items. The
  paged preview helps the editor read the changes, and it changes almost nothing for the server.
- The generation stopped once at 3,000 news, because the kernel stopped the Jahia container of 4 GB.
  The run above used a container of 5 GB with the same heap of 3 GB.
