/**
 * Every stored value of a part of a site, read as root in both workspaces and in each language, to
 * prove that a replacement changed what it was asked to change and nothing else. A key names one
 * value as `<workspace> <language> <path> <property>`; a property that is not translated shows under
 * each language, with the same value.
 */

import {publishAndWaitJobEnding} from '@jahia/cypress';
import {asRoot, gql} from './snr';

export type Snapshot = Record<string, string>;

export const WORKSPACES = ['EDIT', 'LIVE'];

/** Saving an item stamps it: these change on the items a replacement saves, and on no other. */
export const SAVE_STAMPS = ['jcr:lastModified', 'jcr:lastModifiedBy'];

type ReadProperty = {name: string; value: string | null; values: string[] | null};
type ReadNode = {path: string; properties: ReadProperty[]};

const READ_TREE = `query SnrSnapshot($path: String!, $workspace: Workspace!, $language: String!) {
    jcr(workspace: $workspace) {
        nodeByPath(path: $path) {
            path properties(language: $language) { name value values }
            descendants(typesFilter: {types: ["jnt:translation"], multi: NONE}) {
                nodes { path properties(language: $language) { name value values } }
            }
        }
    }
}`;

const keyOf = (workspace: string, language: string, path: string, property: string) => `${workspace} ${language} ${path} ${property}`;

/** The workspace, language, path and property of a key. */
export const partsOf = (key: string): {workspace: string; language: string; path: string; property: string} => {
    const [workspace, language, path, property] = key.split(' ');
    return {workspace, language, path, property};
};

/**
 * Reads every property of the nodes at `paths` and below them. A path missing from a workspace, such as
 * a node never published, adds no key.
 */
export function snapshot(paths: string[], languages: string[] = ['en', 'fr']): Cypress.Chainable<Snapshot> {
    const result: Snapshot = {};
    WORKSPACES.forEach(workspace => languages.forEach(language => paths.forEach(path => {
        gql(asRoot(), READ_TREE, {path, workspace, language}).then(body => {
            const root = body.data?.jcr?.nodeByPath;
            if (root) {
                expect(body.errors, `no error reading ${workspace} ${language} ${path}: ${JSON.stringify(body.errors)}`).to.be.undefined;
            } else {
                expect(workspace, `${path} is missing from ${workspace} only`).to.eq('LIVE');
                return;
            }

            [root, ...root.descendants.nodes].forEach((node: ReadNode) => node.properties.forEach(property => {
                result[keyOf(workspace, language, node.path, property.name)] = JSON.stringify(property.values ?? property.value);
            }));
        });
    })));
    return cy.wrap(result);
}

const PUBLICATION_JOBS = '{ admin { jahia { scheduler { jobs { group jobStatus } } } } }';

/** A job in these states has not ended. A job waits in ADDED or SCHEDULED while others run, such as after a deploy. */
const UNFINISHED = ['ADDED', 'SCHEDULED', 'EXECUTING'];

/**
 * Waits until no publication job is left to run. `publishAndWaitJobEnding` waits for EXECUTING jobs only,
 * and returns while the job still waits its turn; the job then stamps versions (`jcr:baseVersion`,
 * `jcr:predecessors`) and `j:fullpath` during the tests.
 */
export function waitForPublications(): void {
    cy.waitUntil(() => gql(asRoot(), PUBLICATION_JOBS).then(body => {
        const jobs: Array<{group: string; jobStatus: string}> = body.data?.admin?.jahia?.scheduler?.jobs ?? [];
        return !jobs.some(job => job.group === 'PublicationJob' && UNFINISHED.includes(job.jobStatus));
    }), {timeout: 120000, interval: 500, errorMsg: 'A publication job is still waiting or running after 2 minutes'});
}

/** Publishes the site in both languages, waits until the publication has ended, and checks that the snapshot of `paths` reads the live workspace. */
export function publishAll(sitePath: string, paths: string[]): void {
    publishAndWaitJobEnding(sitePath, ['en', 'fr']);
    waitForPublications();
    snapshot(paths).should(values => {
        expect(Object.keys(values).filter(key => key.startsWith('LIVE ')), 'live values').to.not.be.empty;
    });
}

/** The keys whose value differs, or that only one snapshot holds. */
export function changedKeys(before: Snapshot, after: Snapshot): string[] {
    return [...new Set([...Object.keys(before), ...Object.keys(after)])]
        .filter(key => before[key] !== after[key])
        .sort();
}

/**
 * Asserts that the stored values changed exactly at `expected` (keys as `keyOf` builds them, with their
 * new value), and that only the items in `savedPaths` got a new save stamp.
 */
export function expectChanges(before: Snapshot, after: Snapshot, expected: Record<string, unknown>, savedPaths: string[] = []): void {
    const changed = changedKeys(before, after);
    const values = changed.filter(key => !SAVE_STAMPS.includes(partsOf(key).property));
    expect(values, 'the values that changed').to.deep.eq(Object.keys(expected).sort());
    Object.entries(expected).forEach(([key, value]) => {
        expect(after[key], key).to.eq(JSON.stringify(value));
    });
    const stamped = [...new Set(changed.filter(key => SAVE_STAMPS.includes(partsOf(key).property)).map(key => partsOf(key).path))];
    expect(stamped.filter(path => !savedPaths.includes(path)), 'the items saved besides those changed').to.deep.eq([]);
}

/** The key of a value of the default workspace. */
export const edited = (language: string, path: string, property: string): string => keyOf('EDIT', language, path, property);
