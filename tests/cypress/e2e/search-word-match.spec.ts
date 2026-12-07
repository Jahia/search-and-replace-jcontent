import {deleteUser} from '@jahia/cypress';
import {
    PREVIEW,
    PREVIEW_SUMMARY,
    REPLACE,
    SEARCH,
    SearchNode,
    TestUser,
    addNodeTree,
    createTestSite,
    createTestUser,
    deleteTestSite,
    gqlOk,
    props,
    readProperty,
    uuidOf
} from '../support/snr';

// The system names hold none of the terms: a system name that holds the term is a match too
describe('Search and replace - whole words by default, parts of words on request', () => {
    const siteKey = 'snr-word-match';
    const folder = `/sites/${siteKey}/contents/snr`;
    const annex = `${folder}/annex`;
    const replaceFolder = `/sites/${siteKey}/contents/replace`;
    const admin: TestUser = {username: 'snr-word-admin', password: 'snrAdmin1234'};

    const text = (name: string, en: string, fr?: string) => ({
        name, primaryNodeType: 'jnt:text',
        properties: [{name: 'text', language: 'en', value: en}, ...(fr ? [{name: 'text', language: 'fr', value: fr}] : [])]
    });
    const rich = (name: string, en: string) => ({name, primaryNodeType: 'jnt:bigText', properties: [{name: 'text', language: 'en', value: en}]});

    before(() => {
        createTestSite(siteKey);
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'snr', type: 'jnt:contentFolder',
            children: [
                text('finish', 'A lux finish'),
                text('villa', 'A luxe villa'),
                text('manor', 'A luxury manor'),
                text('room', 'A deluxe room'),
                text('hill', 'Over the hill'),
                text('park', 'A theme park'),
                text('gadget', 'Megaflorbix gadget'),
                text('fees', 'Fees', "Les frais d'agence sont offerts"),
                text('contract', 'Contract', "Lorsqu'agence et client signent"),
                text('office', 'Office', 'Une agence à Paris'),
                text('offices', 'Offices', 'Nos agences'),
                rich('brochure', '<p>Deluxe brochure</p>'),
                rich('leaflet', '<p>A luxe leaflet</p>'),
                {name: 'annex', primaryNodeType: 'jnt:contentFolder', children: [
                    text('spa', 'A luxe spa'),
                    text('suites', 'Luxury suites')
                ]}
            ]
        });
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'replace', type: 'jnt:contentFolder',
            children: [text('whole', 'lux, luxe and deluxe'), text('part', 'lux, luxe and deluxe')]
        });
        createTestUser(admin, `/sites/${siteKey}`, ['site-administrator']);
    });

    after(() => {
        deleteUser(admin.username);
        deleteTestSite(siteKey);
    });

    const nodesOf = (term: string, variables: Record<string, unknown> = {}): Cypress.Chainable<SearchNode[]> =>
        gqlOk(admin, SEARCH, {siteKey, term, language: 'en', filters: {path: folder}, ...variables}).its('searchAndReplace.searchNodes.nodes');
    const pathsOf = (term: string, variables: Record<string, unknown> = {}): Cypress.Chainable<string[]> =>
        nodesOf(term, variables).then(nodes => nodes.map(node => node.path.replace(`${folder}/`, '')).sort());

    it('finds whole words by default, with the index: "lux" finds "lux" and none of "luxe", "luxury" or "deluxe"', () => {
        gqlOk(admin, SEARCH, {siteKey, term: 'lux', language: 'en'}).its('searchAndReplace.searchNodes.nodes')
            .then((nodes: SearchNode[]) => nodes.map(node => node.path).sort())
            .should('deep.eq', [`${replaceFolder}/part`, `${replaceFolder}/whole`, `${folder}/finish`]);
    });

    it('finds each term as a whole word with WHOLE_WORD', () => {
        const wordMatch = 'WHOLE_WORD';
        pathsOf('lux', {wordMatch}).should('deep.eq', ['finish']);
        pathsOf('luxe', {wordMatch}).should('deep.eq', ['annex/spa', 'leaflet', 'villa']);
        pathsOf('luxury', {wordMatch}).should('deep.eq', ['annex/suites', 'manor']);
        pathsOf('deluxe', {wordMatch}).should('deep.eq', ['brochure', 'room']);
    });

    it('finds each term inside longer words too with PART_OF_WORD, and marks the hits inside a longer word', () => {
        const wordMatch = 'PART_OF_WORD';
        pathsOf('lux', {wordMatch}).should('deep.eq', ['annex/spa', 'annex/suites', 'brochure', 'finish', 'leaflet', 'manor', 'room', 'villa']);
        pathsOf('luxe', {wordMatch}).should('deep.eq', ['annex/spa', 'brochure', 'leaflet', 'room', 'villa']);
        pathsOf('luxury', {wordMatch}).should('deep.eq', ['annex/suites', 'manor']);
        pathsOf('deluxe', {wordMatch}).should('deep.eq', ['brochure', 'room']);
        gqlOk(admin, `query Inside($siteKey: String!, $path: String!) { searchAndReplace {
            searchNodes(termToSearch: "lux", siteKey: $siteKey, language: "en", wordMatch: PART_OF_WORD, filters: {path: $path}) {
                nodes { path matchingProperties { name insideWord } } } } }`, {siteKey, path: folder})
            .its('searchAndReplace.searchNodes.nodes').should((nodes: Array<{path: string; matchingProperties: Array<{insideWord: boolean}>}>) => {
                const inside = Object.fromEntries(nodes.map(node => [node.path.replace(`${folder}/`, ''), node.matchingProperties[0].insideWord]));
                expect(inside).to.deep.eq({
                    'annex/spa': true, 'annex/suites': true, brochure: true, finish: false, leaflet: true, manor: true, room: true, villa: true
                });
            });
    });

    it('finds a word that the index skips, such as "the", as a whole word', () => {
        pathsOf('the').should('deep.eq', ['hill']);
        pathsOf('the', {wordMatch: 'PART_OF_WORD'}).should('deep.eq', ['hill', 'park']);
    });

    it('finds a French word after an elided word, such as "agence" in "d\'agence" and "Lorsqu\'agence", as a whole word', () => {
        pathsOf('agence', {language: 'fr'}).should('deep.eq', ['contract', 'fees', 'office']);
        pathsOf('agence', {language: 'fr', wordMatch: 'PART_OF_WORD'}).should('deep.eq', ['contract', 'fees', 'office', 'offices']);
    });

    it('finds nothing in WHOLE_WORD for a term only inside longer words, and every text that holds it in PART_OF_WORD', () => {
        pathsOf('florb').should('deep.eq', []);
        pathsOf('florb', {wordMatch: 'PART_OF_WORD'}).should('deep.eq', ['gadget']);
    });

    it('reads only the items of the path filter, and of the content type filter, with PART_OF_WORD', () => {
        const wordMatch = 'PART_OF_WORD';
        pathsOf('lux', {wordMatch, filters: {path: annex}}).should('deep.eq', ['annex/spa', 'annex/suites']);
        pathsOf('lux', {wordMatch, filters: {path: folder, nodeTypes: ['jnt:bigText']}}).should('deep.eq', ['brochure', 'leaflet']);
    });

    it('previews and replaces whole words only with WHOLE_WORD, and parts of words with PART_OF_WORD', () => {
        uuidOf(`${replaceFolder}/whole`).then(uuid => {
            const variables = {siteKey, properties: props(uuid, 'text'), term: 'lux', replacement: 'glow', language: 'en', wordMatch: 'WHOLE_WORD'};
            gqlOk(admin, PREVIEW, variables).its('searchAndReplace.previewReplace.0.propertyPreviews.0.newValue')
                .should('eq', 'glow, luxe and deluxe');
            gqlOk(admin, PREVIEW_SUMMARY, variables).its('searchAndReplace.previewReplaceSummary')
                .should('deep.eq', {occurrences: 1, properties: 1, items: 1, failedItems: 0});
            gqlOk(admin, REPLACE, variables).its('searchAndReplace.replaceInNodes.totalPropertiesUpdated').should('eq', 1);
        });
        uuidOf(`${replaceFolder}/part`).then(uuid => {
            const variables = {siteKey, properties: props(uuid, 'text'), term: 'lux', replacement: 'glow', language: 'en', wordMatch: 'PART_OF_WORD'};
            gqlOk(admin, PREVIEW, variables).its('searchAndReplace.previewReplace.0.propertyPreviews.0.newValue')
                .should('eq', 'glow, glowe and deglowe');
            gqlOk(admin, PREVIEW_SUMMARY, variables).its('searchAndReplace.previewReplaceSummary')
                .should('deep.eq', {occurrences: 3, properties: 1, items: 1, failedItems: 0});
            gqlOk(admin, REPLACE, variables).its('searchAndReplace.replaceInNodes.totalPropertiesUpdated').should('eq', 1);
        });
        readProperty(`${replaceFolder}/whole`, 'text', 'en').its('value').should('eq', 'glow, luxe and deluxe');
        readProperty(`${replaceFolder}/part`, 'text', 'en').its('value').should('eq', 'glow, glowe and deglowe');
    });
});
