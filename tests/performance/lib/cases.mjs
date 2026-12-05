/**
 * The steps the performance test measures. Each case has a `step` that sends the timed GraphQL call(s)
 * and returns its measures; `prepare` and `cleanup` run outside the measure. The GraphQL documents ask
 * for the fields the UI asks for (src/javascript/SearchAndReplace/SearchAndReplace.gql-queries.ts), so
 * the response sizes are those of the UI.
 *
 * The terms come from groovy/generate-news.groovy: "northwind" is in 90 % of the news, "zephyrine" and
 * "NORTHWIND" in 1 % each.
 */

const SEARCH = `query SearchNodesQuery($termToSearch: String!, $siteKey: String!, $language: String!,
        $filters: InputSearchAndReplaceSearchFiltersInput, $limit: Int, $deepSearch: Boolean, $matchCase: Boolean) {
    searchAndReplace {
        searchNodes(termToSearch: $termToSearch, siteKey: $siteKey, language: $language, filters: $filters, limit: $limit,
                deepSearch: $deepSearch, matchCase: $matchCase) {
            truncated
            nodes {
                uuid path name displayName nodeType nodeTypeLabel lastModified parentContainerPath
                matchingProperties { name value label replaceable notReplaceableReason }
            }
        }
    }
}`;

const PREVIEW = `query PreviewReplaceQuery($siteKey: String!, $properties: [InputSearchAndReplacePropertyRef!]!,
        $termToReplace: String!, $replacementTerm: String!, $language: String!, $searchMode: SearchAndReplaceSearchMode) {
    searchAndReplace {
        previewReplace(siteKey: $siteKey, properties: $properties, termToReplace: $termToReplace,
                replacementTerm: $replacementTerm, language: $language, searchMode: $searchMode) {
            nodeUuid nodePath error propertyPreviews { name currentValue newValue label occurrences }
        }
    }
}`;

const PREVIEW_SUMMARY = `query PreviewReplaceSummaryQuery($siteKey: String!, $properties: [InputSearchAndReplacePropertyRef!]!,
        $termToReplace: String!, $replacementTerm: String!, $language: String!, $searchMode: SearchAndReplaceSearchMode) {
    searchAndReplace {
        previewReplaceSummary(siteKey: $siteKey, properties: $properties, termToReplace: $termToReplace,
                replacementTerm: $replacementTerm, language: $language, searchMode: $searchMode) {
            occurrences properties items failedItems
        }
    }
}`;

const REPLACE = `mutation ReplaceInNodesMutation($siteKey: String!, $properties: [InputSearchAndReplacePropertyRef!]!,
        $termToReplace: String!, $replacementTerm: String!, $language: String!, $searchMode: SearchAndReplaceSearchMode) {
    searchAndReplace {
        replaceInNodes(siteKey: $siteKey, properties: $properties, termToReplace: $termToReplace,
                replacementTerm: $replacementTerm, language: $language, searchMode: $searchMode) {
            successfulNodes unchangedNodes failedNodes totalPropertiesUpdated errors { nodeUuid message nodePath }
        }
    }
}`;

/** The time an editor waits for each kind of step without losing the flow: the budget a step must hold. */
const BUDGETS = {
    interactive: 2000,
    explicitSlow: 15000,
    batch: 10000
};

/** Runs one search as the editor, and returns its measures and its rows. */
async function search(ctx, variables) {
    const {data, ms, bytes} = await ctx.jahia.graphql(ctx.editor, SEARCH, {
        siteKey: ctx.site,
        language: 'en',
        limit: 200,
        ...variables
    });
    const result = data.searchAndReplace.searchNodes;
    const rows = result.nodes.reduce((count, node) => count + node.matchingProperties.length, 0);
    return {ms, bytes, items: result.nodes.length, rows, truncated: result.truncated, nodes: result.nodes};
}

function searchCase(name, label, budgetMs, variables, runs) {
    return {
        name,
        label,
        budgetMs,
        runs,
        step: async ctx => {
            const {nodes, ...measures} = await search(ctx, typeof variables === 'function' ? variables(ctx) : variables);
            return measures;
        }
    };
}

/** The replaceable properties of the first 200 items that hold "northwind", as the UI selects them. */
async function selectedProperties(ctx) {
    const {nodes} = await search(ctx, {termToSearch: 'northwind', matchCase: true});
    return nodes.flatMap(node => node.matchingProperties
        .filter(property => property.replaceable)
        .map(property => ({nodeUuid: node.uuid, name: property.name})));
}

function countItems(properties) {
    return new Set(properties.map(property => property.nodeUuid)).size;
}

async function preview(ctx, properties) {
    const {data, ms, bytes} = await ctx.jahia.graphql(ctx.editor, PREVIEW, {
        siteKey: ctx.site,
        properties,
        termToReplace: 'northwind',
        replacementTerm: 'southwind',
        language: 'en',
        searchMode: 'EXACT_MATCH'
    });
    const previews = data.searchAndReplace.previewReplace;
    const failed = previews.filter(item => item.error).length;
    if (failed > 0) {
        throw new Error(`the preview failed on ${failed} items`);
    }
    const unchanged = previews.filter(item => item.propertyPreviews.length === 0).length;
    if (unchanged > 0) {
        throw new Error(`the preview changes nothing in ${unchanged} items`);
    }
    return {ms, bytes, items: previews.length, rows: previews.reduce((count, item) => count + item.propertyPreviews.length, 0)};
}

async function previewSummary(ctx, properties) {
    const {data, ms, bytes} = await ctx.jahia.graphql(ctx.editor, PREVIEW_SUMMARY, {
        siteKey: ctx.site,
        properties,
        termToReplace: 'northwind',
        replacementTerm: 'southwind',
        language: 'en',
        searchMode: 'EXACT_MATCH'
    });
    const summary = data.searchAndReplace.previewReplaceSummary;
    if (summary.failedItems > 0) {
        throw new Error(`the summary cannot preview ${summary.failedItems} of the selected items`);
    }
    if (summary.items < countItems(properties)) {
        throw new Error(`the summary counts ${summary.items} of the ${countItems(properties)} selected items`);
    }
    return {ms, bytes, items: summary.items, rows: summary.properties};
}

async function replace(ctx, properties, term, replacement) {
    const {data, ms, bytes} = await ctx.jahia.graphql(ctx.editor, REPLACE, {
        siteKey: ctx.site,
        properties,
        termToReplace: term,
        replacementTerm: replacement,
        language: 'en',
        searchMode: 'EXACT_MATCH'
    });
    const result = data.searchAndReplace.replaceInNodes;
    if (result.failedNodes.length > 0) {
        throw new Error(`the replacement failed on ${result.failedNodes.length} items: ${result.errors[0]?.message}`);
    }
    return {ms, bytes, items: result.successfulNodes.length, rows: result.totalPropertiesUpdated};
}

/**
 * The cases, in the order they run. The replacement runs last and leaves the site as it found it: it
 * replaces "northwind" with "southwind" in 200 items, then back, and each way is one sample.
 *
 * @param {{runs: number, deepRuns: number, previewPageSize: number, concurrentEditors: number, batchSize: number}} options
 */
export function cases({runs, deepRuns, previewPageSize, concurrentEditors, batchSize}) {
    return [
        {
            name: 'probe-overhead',
            label: 'Empty step: the cost of the probes, subtracted from every other case',
            runs,
            step: async () => ({ms: 0, bytes: 0})
        },
        searchCase('search-frequent', 'Search "northwind" (90 % of the news), first 200 items',
            BUDGETS.interactive, {termToSearch: 'northwind'}, runs),
        searchCase('search-frequent-fr', 'The same search in French',
            BUDGETS.interactive, {termToSearch: 'northwind', language: 'fr'}, runs),
        searchCase('search-rare', 'Search "zephyrine" (1 % of the news)',
            BUDGETS.interactive, {termToSearch: 'zephyrine'}, runs),
        searchCase('search-match-case', 'Search "NORTHWIND" with Match case: the index finds 90 %, 1 % match',
            BUDGETS.interactive, {termToSearch: 'NORTHWIND', matchCase: true}, runs),
        searchCase('search-limit-1000', 'Search "northwind" with the largest limit of the API, 1000 items',
            BUDGETS.interactive, {termToSearch: 'northwind', limit: 1000}, runs),
        searchCase('search-filter-type', 'Search "northwind", content type filter News',
            BUDGETS.interactive, {termToSearch: 'northwind', filters: {nodeTypes: ['jnt:news']}}, runs),
        searchCase('search-filter-path', `Search "northwind", path filter on one folder of ${batchSize} news`,
            BUDGETS.interactive,
            ctx => ({termToSearch: 'northwind', filters: {path: `/sites/${ctx.site}/contents/perf-news/batch-000`}}), runs),
        searchCase('search-filter-date', 'Search "northwind", modified before 2000: the filter keeps nothing',
            BUDGETS.interactive, {termToSearch: 'northwind', filters: {modifiedBefore: '2000-01-01'}}, runs),
        searchCase('search-parts-frequent', 'Search "orthwin" with "Also find parts of words": the scan stops at 200 items',
            BUDGETS.explicitSlow, {termToSearch: 'orthwin', deepSearch: true}, deepRuns),
        searchCase('search-parts-rare', 'Search "ephyrin" with "Also find parts of words": the scan reads the whole site',
            BUDGETS.explicitSlow, {termToSearch: 'ephyrin', deepSearch: true}, deepRuns),
        {
            name: 'search-concurrent',
            label: `${concurrentEditors} editors search "northwind" at the same time (time of the last answer)`,
            budgetMs: BUDGETS.interactive * 2,
            runs,
            step: async ctx => {
                const start = performance.now();
                const results = await Promise.all(Array.from({length: concurrentEditors},
                    () => search(ctx, {termToSearch: 'northwind'})));
                return {
                    ms: performance.now() - start,
                    bytes: results.reduce((sum, result) => sum + result.bytes, 0),
                    items: results.reduce((sum, result) => sum + result.items, 0),
                    rows: results.reduce((sum, result) => sum + result.rows, 0)
                };
            }
        },
        {
            name: 'preview-all',
            label: 'Preview of the 200 selected items at once',
            budgetMs: BUDGETS.batch,
            runs,
            prepare: async ctx => ({properties: await selectedProperties(ctx)}),
            step: (ctx, state) => preview(ctx, state.properties)
        },
        {
            name: 'preview-page',
            label: `Preview of one page of ${previewPageSize} selected items`,
            budgetMs: BUDGETS.interactive,
            runs,
            prepare: async ctx => {
                const properties = await selectedProperties(ctx);
                const firstItems = [...new Set(properties.map(property => property.nodeUuid))].slice(0, previewPageSize);
                return {properties: properties.filter(property => firstItems.includes(property.nodeUuid))};
            },
            step: (ctx, state) => preview(ctx, state.properties)
        },
        {
            name: 'preview-summary',
            label: 'Summary of the preview of the 200 selected items, which the UI sends with each Preview',
            budgetMs: BUDGETS.interactive,
            runs,
            prepare: async ctx => ({properties: await selectedProperties(ctx)}),
            step: (ctx, state) => previewSummary(ctx, state.properties)
        },
        {
            name: 'replace',
            label: 'Replacement in the 200 selected items (one save per item)',
            budgetMs: BUDGETS.batch,
            runs: runs % 2 === 0 ? runs : runs + 1,
            prepare: async ctx => {
                const properties = await selectedProperties(ctx);
                if (countItems(properties) < 200) {
                    throw new Error(`200 items expected for the replacement, the search found ${countItems(properties)}`);
                }
                return {properties, replaced: false};
            },
            step: async (ctx, state) => {
                const measures = state.replaced ?
                    await replace(ctx, state.properties, 'southwind', 'northwind') :
                    await replace(ctx, state.properties, 'northwind', 'southwind');
                state.replaced = !state.replaced;
                if (measures.items < countItems(state.properties)) {
                    throw new Error(`the replacement changed ${measures.items} of the ${countItems(state.properties)} selected items`);
                }
                return measures;
            },
            // The server saves each item on its own: a step that throws can leave some items with "southwind".
            cleanup: async (ctx, state) => {
                if (state.properties) {
                    await replace(ctx, state.properties, 'southwind', 'northwind');
                }
            }
        }
    ];
}
