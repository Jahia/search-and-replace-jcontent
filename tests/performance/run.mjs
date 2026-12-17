#!/usr/bin/env node
/**
 * Performance test of search and replace: generates a large site, then measures the search, the preview
 * and the replacement on it, with the time of each step and the load of the server (heap, JCR).
 *
 *   JAHIA_URL=http://localhost:8080 SUPER_USER_PASSWORD=<password> node tests/performance/run.mjs
 *
 * The Jahia must run the module under test and the news module (any instance provisioned with Digitall
 * has it). The test uses root for the Groovy console only; the steps run as an editor it creates. It
 * writes the report to tests/performance/results/. Run with --help for the options.
 */
import {parseArgs} from 'node:util';
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';
import {Jahia} from './lib/jahia.mjs';
import {cases} from './lib/cases.mjs';
import {markdown, serverDelta, summarise} from './lib/report.mjs';

const BATCH_SIZE = 100;
const BATCHES_PER_CALL = 10;
const EDITOR = 'snr-perf-editor';

const here = dirname(fileURLToPath(import.meta.url));
const groovy = name => join(here, 'groovy', name);

const USAGE = `Usage: JAHIA_URL=<url> SUPER_USER_PASSWORD=<password> node tests/performance/run.mjs [options]

  --news <n>               news to generate, a multiple of ${BATCH_SIZE} (default 10000)
  --site <key>             site of the test, created when missing (default snr-perf)
  --runs <n>               measured calls per case, after one warm-up call (default 5)
  --deep-runs <n>          measured calls of a scan of the whole site (default 3)
  --preview-page-size <n>  items in one page of the preview (default 20)
  --editors <n>            editors of the concurrent search (default 5)
  --only <names>           cases to run, separated by commas (default all)
  --out <dir>              folder of the report (default tests/performance/results)
  --strict                 exit 2 when a case is over its budget

Environment: JAHIA_URL (default http://localhost:8080), SUPER_USER_PASSWORD (default root1234),
SNR_TEMPLATE_SET (template set of a new site, default dx-base-demo-templates).`;

function integer(value, name) {
    const number = Number(value);
    if (!Number.isInteger(number) || number < 1) {
        throw new Error(`--${name} takes a positive integer, not ${value}`);
    }
    return number;
}

function readOptions() {
    const {values} = parseArgs({
        options: {
            news: {type: 'string', default: '10000'},
            site: {type: 'string', default: 'snr-perf'},
            runs: {type: 'string', default: '5'},
            'deep-runs': {type: 'string', default: '3'},
            'preview-page-size': {type: 'string', default: '20'},
            editors: {type: 'string', default: '5'},
            only: {type: 'string'},
            out: {type: 'string', default: join(here, 'results')},
            strict: {type: 'boolean', default: false},
            help: {type: 'boolean', default: false}
        }
    });
    if (values.help) {
        console.log(USAGE);
        process.exit(0);
    }
    const news = integer(values.news, 'news');
    if (news % BATCH_SIZE !== 0) {
        throw new Error(`--news must be a multiple of ${BATCH_SIZE}`);
    }
    if (!/^[A-Za-z0-9_-]+$/.test(values.site)) {
        throw new Error('--site takes a site key: letters, digits, - and _');
    }
    return {
        news,
        site: values.site,
        runs: integer(values.runs, 'runs'),
        deepRuns: integer(values['deep-runs'], 'deep-runs'),
        previewPageSize: integer(values['preview-page-size'], 'preview-page-size'),
        concurrentEditors: integer(values.editors, 'editors'),
        only: values.only ? values.only.split(',').map(name => name.trim()) : null,
        out: values.out,
        strict: values.strict,
        batchSize: BATCH_SIZE
    };
}

/** Creates the site and the editor, then writes the news that are missing, ten batches per call. */
async function prepareSite(jahia, options, editor) {
    const password = Buffer.from(editor.password, 'utf8').toString('base64');
    const setup = await jahia.groovy(groovy('setup-site.groovy'), {
        SITE: options.site,
        TEMPLATE_SET: process.env.SNR_TEMPLATE_SET || 'dx-base-demo-templates',
        USER: editor.username,
        PASSWORD_BASE64: password
    });
    // The console answers 200 with the stack trace of a script that throws.
    if (setup !== `site=${options.site} user=${editor.username}`) {
        throw new Error(`setup-site.groovy failed: ${setup.slice(0, 1000)}`);
    }
    try {
        await jahia.graphql(editor, '{ currentUser { username } }');
    } catch (error) {
        throw new Error(`the editor ${editor.username} cannot log in: ${error.message}`);
    }
    const batches = options.news / BATCH_SIZE;
    let generatedMs = 0;
    let created = 0;
    for (let first = 0; first < batches; first += BATCHES_PER_CALL) {
        const last = Math.min(first + BATCHES_PER_CALL, batches) - 1;
        const result = await jahia.groovyJson(groovy('generate-news.groovy'), {
            SITE: options.site,
            FIRST_BATCH: first,
            LAST_BATCH: last,
            BATCH_SIZE
        });
        generatedMs += result.ms;
        created += result.created;
        if (result.batches > batches) {
            throw new Error(`the site ${options.site} holds ${result.batches * BATCH_SIZE} news, more than --news: ` +
                'choose another --site, or the same --news as before');
        }
        console.log(`  news ${(first * BATCH_SIZE).toLocaleString('en-US')} to ${((last + 1) * BATCH_SIZE - 1).toLocaleString('en-US')}: ` +
            (result.created ? `written in ${Math.round(result.ms / 1000)} s` : 'already there'));
    }
    return {news: options.news, generatedMs: created > 0 ? generatedMs : null};
}

/** Runs one case: a warm-up call, then the measured calls, each between two probes of the server. */
async function runCase(jahia, ctx, testCase) {
    const result = {name: testCase.name, label: testCase.label, budgetMs: testCase.budgetMs, samples: []};
    let state = {};
    try {
        state = testCase.prepare ? await testCase.prepare(ctx) : {};
        for (let run = 0; run <= testCase.runs; run++) {
            const start = await jahia.groovyJson(groovy('probe.groovy'), {MODE: 'start'});
            const measures = await testCase.step(ctx, state);
            const stop = await jahia.groovyJson(groovy('probe.groovy'), {MODE: 'stop'});
            if (run > 0) {
                result.samples.push({...measures, server: serverDelta(start, stop, ctx.site)});
            }
        }
    } catch (error) {
        result.error = error.message;
    } finally {
        if (testCase.cleanup) {
            try {
                await testCase.cleanup(ctx, state);
            } catch (error) {
                result.cleanupError = error.message;
            }
        }
    }
    return result;
}

/** The cases that --only names, with probe-overhead first; refuses a name that no case holds. */
function selectCases(all, only) {
    if (!only) {
        return all;
    }
    const names = all.map(testCase => testCase.name);
    const unknown = only.filter(name => !names.includes(name));
    if (unknown.length > 0) {
        throw new Error(`--only: no case named ${unknown.join(', ')}. The cases: ${names.join(', ')}`);
    }
    return all.filter(testCase => testCase.name === 'probe-overhead' || only.includes(testCase.name));
}

async function main() {
    const options = readOptions();
    const selected = selectCases(cases(options), options.only);
    const jahia = new Jahia(process.env.JAHIA_URL || 'http://localhost:8080', process.env.SUPER_USER_PASSWORD || 'root1234');
    const editor = {username: EDITOR, password: randomBytes(18).toString('base64url')};
    const startedAt = new Date().toISOString().replace(/\.\d+Z$/, 'Z');

    console.log(`Site ${options.site} on ${jahia.url}`);
    const dataset = await prepareSite(jahia, options, editor);
    const server = await jahia.groovyJson(groovy('server-info.groovy'), {SITE: options.site});
    if (server.moduleState !== 'ACTIVE') {
        throw new Error(`the module search-and-replace is ${server.moduleState ?? 'not installed'}`);
    }

    const ctx = {jahia, editor, site: options.site};
    const results = [];
    for (const testCase of selected) {
        console.log(`${testCase.name}: ${testCase.label}`);
        const result = await runCase(jahia, ctx, testCase);
        console.log(result.error ? `  failed: ${result.error}` :
            `  ${result.samples.map(sample => Math.round(sample.ms)).join(', ')} ms`);
        if (result.cleanupError) {
            console.log(`  cleanup failed: ${result.cleanupError}`);
        }
        results.push(result);
    }
    const serverAfter = await jahia.groovyJson(groovy('server-info.groovy'), {SITE: options.site});

    const overhead = summarise(results[0]).server;
    const summaries = results.map((result, index) => index === 0 ? summarise(result) : summarise(result, overhead));
    const run = {startedAt, options, dataset, server, serverAfter, summaries, samples: results};
    const report = markdown(run);
    mkdirSync(options.out, {recursive: true});
    const base = join(options.out, `${startedAt.replace(/[:]/g, '')}-${options.news}-news`);
    writeFileSync(`${base}.json`, JSON.stringify(run, null, 2));
    writeFileSync(`${base}.md`, report);
    console.log(`\n${report}\nReport: ${base}.md`);

    if (summaries.some(summary => summary.error || summary.cleanupError)) {
        process.exit(1);
    }
    if (options.strict && summaries.some(summary => summary.budgetMs && summary.ms > summary.budgetMs)) {
        process.exit(2);
    }
}

main().catch(error => {
    console.error(error.message);
    process.exit(1);
});
