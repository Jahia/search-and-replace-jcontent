/**
 * Turns the samples of each case into medians, net of the probes' own cost, and writes them as a
 * Markdown report.
 */

const MB = 1024 * 1024;

/**
 * The server measures of one sample: the difference between the probe that ends it and the one that
 * starts it. The JCR queries are those on the site, read from their statements: Jahia runs other queries
 * of its own at any time.
 */
export function serverDelta(start, stop, site) {
    const onSite = new RegExp(`'/sites/${site}['/]`);
    const siteQueries = stop.queries.filter(query => onSite.test(query.statement));
    return {
        allocatedMB: (stop.allocatedBytes - start.allocatedBytes) / MB,
        gcCount: stop.gcCount - start.gcCount,
        gcMs: stop.gcMs - start.gcMs,
        oldPeakMB: stop.oldPeakBytes === null ? null : stop.oldPeakBytes / MB,
        heapUsedMB: stop.heapUsedBytes / MB,
        queries: siteQueries.reduce((count, query) => count + query.count, 0),
        queryMs: stop.jcr.QUERY_DURATION,
        sessionReads: stop.jcr.SESSION_READ_COUNTER,
        sessionWrites: stop.jcr.SESSION_WRITE_COUNTER,
        bundleReads: stop.jcr.BUNDLE_READ_COUNTER,
        bundleWrites: stop.jcr.BUNDLE_WRITE_COUNTER,
        cacheMisses: stop.jcr.BUNDLE_CACHE_MISS_COUNTER,
        statements: siteQueries
    };
}

/** The measures of the probes themselves, which every server measure holds once. */
const NET_OF_PROBES = ['allocatedMB', 'queryMs', 'sessionReads', 'sessionWrites', 'bundleReads', 'bundleWrites', 'cacheMisses'];

export function median(values) {
    const sorted = values.filter(value => typeof value === 'number' && !Number.isNaN(value)).sort((a, b) => a - b);
    if (sorted.length === 0) {
        return null;
    }
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Summarises the samples of one case: the median of each measure, the range of the time, and the server
 * measures net of `overhead`, the medians of the empty step.
 */
export function summarise(result, overhead) {
    const samples = result.samples;
    const pick = (key, from = sample => sample) => median(samples.map(sample => from(sample)?.[key]));
    const server = {};
    for (const key of Object.keys(samples[0]?.server ?? {})) {
        if (key === 'statements') {
            continue;
        }
        const value = pick(key, sample => sample.server);
        server[key] = overhead && NET_OF_PROBES.includes(key) && value !== null ? Math.max(0, value - (overhead[key] ?? 0)) : value;
    }
    const times = samples.map(sample => sample.ms);
    return {
        name: result.name,
        label: result.label,
        budgetMs: result.budgetMs,
        runs: samples.length,
        ms: median(times),
        minMs: times.length ? Math.min(...times) : null,
        maxMs: times.length ? Math.max(...times) : null,
        items: pick('items'),
        rows: pick('rows'),
        truncated: samples[0]?.truncated,
        kb: samples.length ? pick('bytes') / 1024 : null,
        server,
        statements: samples[samples.length - 1]?.server?.statements ?? [],
        error: result.error,
        cleanupError: result.cleanupError
    };
}

const round = (value, digits = 0) => value === null || value === undefined ? '' : Number(value).toFixed(digits);
const thousands = value => value === null || value === undefined ? '' : Math.round(value).toLocaleString('en-US');

function verdict(summary) {
    if (summary.error) {
        return 'failed';
    }
    if (!summary.budgetMs) {
        return '';
    }
    return summary.ms <= summary.budgetMs ? 'within' : '**over**';
}

/** The report of a run, in Markdown. */
export function markdown(run) {
    const {server, dataset, options, summaries} = run;
    const lines = [
        `# Performance of search and replace: ${run.startedAt}`,
        '',
        '## Setup',
        '',
        `- Jahia: ${server.jahia}, ${server.java}, ${server.gc}, ${server.processors} processors, heap ${round(server.heapMaxBytes / MB)} MB.`,
        `- Module: search-and-replace ${server.moduleVersion} (${server.moduleState}), built ${server.moduleBuilt ?? 'at an unknown time'}.`,
        `- Site \`${options.site}\`: ${thousands(dataset.news)} news in English and French, in folders of ${options.batchSize}, ` +
        `${thousands(server.siteNodes)} nodes in all. Generation: ${dataset.generatedMs === null ? 'reused' : round(dataset.generatedMs / 1000) + ' s'}.`,
        `- Each case: one warm-up call, then ${options.runs} measured calls (${options.deepRuns} for a scan of the site). ` +
        'The time is the median, to the last byte of the answer, as the editor; the range follows.',
        `- Live heap after a full GC: ${round(server.heapLiveBytes / MB)} MB before the cases, ${round(run.serverAfter.heapLiveBytes / MB)} MB after.`,
        '',
        '## Results',
        '',
        '| Case | Time (ms) | Range (ms) | Budget | Items | Rows | Answer (KB) | Allocated (MB) | GC | JCR queries | Session reads | Bundle reads |',
        '| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'
    ];
    for (const summary of summaries) {
        if (summary.name === 'probe-overhead') {
            continue;
        }
        const s = summary.server;
        const budget = summary.budgetMs ? `${thousands(summary.budgetMs)}: ${verdict(summary)}` : verdict(summary);
        const range = summary.minMs === null ? '' : `${thousands(summary.minMs)}–${thousands(summary.maxMs)}`;
        lines.push(`| ${summary.name} | ${thousands(summary.ms)} | ${range} | ${budget} | ` +
            `${thousands(summary.items)}${summary.truncated ? '+' : ''} | ${thousands(summary.rows)} | ${thousands(summary.kb)} | ` +
            `${thousands(s.allocatedMB)} | ${s.gcCount ? `${round(s.gcCount)} (${round(s.gcMs)} ms)` : '0'} | ${round(s.queries)} | ` +
            `${thousands(s.sessionReads)} | ${thousands(s.bundleReads)} |`);
    }
    lines.push('', '## Cases', '');
    for (const summary of summaries) {
        lines.push(`- \`${summary.name}\`: ${summary.label}.${summary.error ? ` Failed: ${summary.error}` : ''}` +
            `${summary.cleanupError ? ` Cleanup failed: ${summary.cleanupError}` : ''}`);
    }
    const overhead = summaries.find(summary => summary.name === 'probe-overhead');
    if (overhead) {
        const s = overhead.server;
        lines.push('', '## How to read it', '',
            '- Items: the content items returned; `+` means the search stopped at its limit. Rows: the properties, one row each in the UI.',
            '- Server measures are medians over the window of each call, minus the window of an empty step ' +
            `(${round(s.allocatedMB)} MB allocated, ${thousands(s.sessionReads)} session reads: the probes' own cost).`,
            '- Allocated: bytes allocated by all threads of the JVM. GC: collections during the window, and their time.',
            '- JCR queries: the queries Jackrabbit ran on the site. Session reads: item reads of JCR sessions. Bundle reads: nodes read from the database, ' +
            'past the bundle cache.');
    }
    return lines.join('\n') + '\n';
}
