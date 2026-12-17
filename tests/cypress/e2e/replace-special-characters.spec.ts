import {deleteUser} from '@jahia/cypress';
import {
    PREVIEW,
    PREVIEW_SUMMARY,
    REPLACE,
    SEARCH,
    TestUser,
    addNodeTree,
    createTestSite,
    createTestUser,
    deleteTestSite,
    gqlOk,
    matchesOf,
    props,
    readProperty,
    uuidOf
} from '../support/snr';

/**
 * A term or a replacement that holds an apostrophe, a typographic apostrophe or an accent is written as typed and
 * read back as written, in plain text and in rich text.
 */
describe('Search and replace - apostrophes and accents are written and read back as typed', () => {
    const siteKey = 'snr-characters';
    const folder = `/sites/${siteKey}/contents/chars`;
    const admin: TestUser = {username: 'snr-characters-admin', password: 'snrAdmin1234'};

    // The names hold none of the terms: a match in a system name would be a row of its own
    const items: Array<{name: string; type: string; value: string}> = [
        {name: 'plain-straight', type: 'jnt:text', value: 'Numbat\'s den'},
        {name: 'plain-curly', type: 'jnt:text', value: 'Numbat’s tail'},
        {name: 'plain-accent', type: 'jnt:text', value: 'Le café du coin'},
        {name: 'plain-into', type: 'jnt:text', value: 'Kiosk corner'},
        {name: 'rich-straight', type: 'jnt:bigText', value: '<p>Numbat\'s den</p>'},
        {name: 'rich-curly', type: 'jnt:bigText', value: '<p>Numbat’s tail</p>'},
        {name: 'rich-accent', type: 'jnt:bigText', value: '<p>Le café du coin</p>'},
        {name: 'rich-into', type: 'jnt:bigText', value: '<p>Kiosk corner</p>'},
        // The forms a rich text editor may store
        {name: 'ref-straight', type: 'jnt:bigText', value: '<p>L&#39;agence Wombat</p>'},
        {name: 'ref-curly', type: 'jnt:bigText', value: '<p>L&rsquo;office Wombat</p>'},
        {name: 'ref-accent', type: 'jnt:bigText', value: '<p>Caf&eacute; Wombat</p>'}
    ];

    before(() => {
        createTestSite(siteKey);
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'chars', type: 'jnt:contentFolder',
            children: items.map(item => ({name: item.name, primaryNodeType: item.type, properties: [{name: 'text', language: 'en', value: item.value}]}))
        });
        createTestUser(admin, `/sites/${siteKey}`, ['site-administrator']);
    });

    after(() => {
        deleteUser(admin.username);
        deleteTestSite(siteKey);
    });

    /**
     * Searches the term, expects the item among the rows that can be replaced, then previews, sums up and replaces it,
     * and reads the stored value.
     */
    const replaceAndReadBack = (name: string, term: string, replacement: string, expected: string) => {
        const path = `${folder}/${name}`;
        gqlOk(admin, SEARCH, {siteKey, term, language: 'en'}).then(data => {
            const [match] = matchesOf(data.searchAndReplace.searchNodes.nodes, path);
            expect(match, `${name}: the row of "${term}" can be replaced`).to.include({name: 'text', replaceable: true, notReplaceableReason: null});
        });
        uuidOf(path).then(uuid => {
            const variables = {siteKey, properties: props(uuid, 'text'), term, replacement, language: 'en'};
            gqlOk(admin, PREVIEW, variables).its('searchAndReplace.previewReplace.0.propertyPreviews.0.newValue').should('eq', expected);
            gqlOk(admin, PREVIEW_SUMMARY, variables).its('searchAndReplace.previewReplaceSummary')
                .should('deep.eq', {occurrences: 1, properties: 1, items: 1, failedItems: 0});
            gqlOk(admin, REPLACE, variables).its('searchAndReplace.replaceInNodes').should(result => {
                expect(result.successfulNodes, `${name} saved`).to.deep.eq([uuid]);
                expect(result.totalPropertiesUpdated).to.eq(1);
            });
        });
        readProperty(path, 'text', 'en').its('value').should('eq', expected);
    };

    it('replaces a term with a straight apostrophe, a typographic apostrophe or an accent, in plain text', () => {
        replaceAndReadBack('plain-straight', 'Numbat\'s', 'Bilby\'s', 'Bilby\'s den');
        replaceAndReadBack('plain-curly', 'Numbat’s', 'Bilby’s', 'Bilby’s tail');
        replaceAndReadBack('plain-accent', 'café', 'bistrot', 'Le bistrot du coin');
    });

    it('writes a replacement with apostrophes and accents in plain text', () => {
        replaceAndReadBack('plain-into', 'kiosk', 'Café l’Étoile d\'Or', 'Café l’Étoile d\'Or corner');
    });

    it('replaces a term with a straight apostrophe, a typographic apostrophe or an accent, in rich text', () => {
        replaceAndReadBack('rich-straight', 'Numbat\'s', 'Bilby\'s', '<p>Bilby\'s den</p>');
        replaceAndReadBack('rich-curly', 'Numbat’s', 'Bilby’s', '<p>Bilby’s tail</p>');
        replaceAndReadBack('rich-accent', 'café', 'bistrot', '<p>Le bistrot du coin</p>');
    });

    it('writes a replacement with apostrophes, accents and an ampersand in rich text, and escapes the ampersand only', () => {
        replaceAndReadBack('rich-into', 'kiosk', 'Café l’Étoile d\'Or & co', '<p>Café l’Étoile d\'Or &amp; co corner</p>');
    });

    // A rich text editor may store a character as a reference: the term typed in the search is not read as that reference
    it('lists a typed apostrophe or accent against the character reference a rich text stores as a different spelling, and writes nothing', () => {
        const cases = [
            {name: 'ref-straight', terms: ['L\'agence', 'L’agence'], value: '<p>L&#39;agence Wombat</p>'},
            {name: 'ref-curly', terms: ['L’office', 'L\'office'], value: '<p>L&rsquo;office Wombat</p>'},
            {name: 'ref-accent', terms: ['café'], value: '<p>Caf&eacute; Wombat</p>'}
        ];
        cases.forEach(({name, terms, value}) => terms.forEach(term => {
            const path = `${folder}/${name}`;
            gqlOk(admin, SEARCH, {siteKey, term, language: 'en'}).then(data => {
                const [match] = matchesOf(data.searchAndReplace.searchNodes.nodes, path);
                expect(match, `${name}: "${term}"`).to.include({replaceable: false, notReplaceableReason: 'DIFFERENT_SPELLING'});
            });
            uuidOf(path).then(uuid => {
                const variables = {siteKey, properties: props(uuid, 'text'), term, replacement: 'Bilby', language: 'en'};
                gqlOk(admin, PREVIEW, variables).its('searchAndReplace.previewReplace.0.propertyPreviews').should('deep.eq', []);
                gqlOk(admin, PREVIEW_SUMMARY, variables).its('searchAndReplace.previewReplaceSummary')
                    .should('deep.eq', {occurrences: 0, properties: 0, items: 0, failedItems: 0});
                gqlOk(admin, REPLACE, variables).its('searchAndReplace.replaceInNodes').should(result => {
                    expect(result.successfulNodes).to.be.empty;
                    expect(result.unchangedNodes).to.deep.eq([uuid]);
                });
            });
            readProperty(path, 'text', 'en').its('value').should('eq', value);
        }));
        // Another term of the same value replaces, and keeps the reference
        replaceAndReadBack('ref-accent', 'Wombat', 'Bilby', '<p>Caf&eacute; Bilby</p>');
    });
});
