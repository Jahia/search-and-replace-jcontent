import {deleteUser} from '@jahia/cypress';
import {
    PREVIEW,
    PREVIEW_SUMMARY,
    REPLACE,
    SEARCH,
    SearchNode,
    TestUser,
    addNodeTree,
    asRoot,
    createTestSite,
    createTestUser,
    deleteTestSite,
    gql,
    gqlOk,
    matchesOf,
    props,
    readProperty,
    uuidOf
} from '../support/snr';

describe('Search and replace - search bounds and batches', () => {
    const siteKey = 'snr-batch';
    const folder = `/sites/${siteKey}/contents/snr`;
    const pagePath = `/sites/${siteKey}/home/snr-batch-page`;
    const slowText = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!';
    // A backreference disables the JDK's loop memoization: about 30 s on the slow text without the limit
    const slowRegex = '(a+)+\\1b';
    const admin: TestUser = {username: 'snr-batch-admin', password: 'snrAdmin1234'};

    const text = (name: string, value: string) => ({name, primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value}]});
    const rich = (name: string, value: string) => ({name, primaryNodeType: 'jnt:bigText', properties: [{name: 'text', language: 'en', value}]});

    before(() => {
        createTestSite(siteKey);
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'snr', type: 'jnt:contentFolder',
            children: [
                text('widget1', 'Widget one'),
                text('widget2', 'Widget two'),
                text('widget3', 'Widget three'),
                text('accent', 'Le Café du coin'),
                text('partial', 'Megazorblaxian'),
                text('quick', 'xaab'),
                text('case-exact', 'Acme Corp'),
                text('case-upper', 'ACME CORP'),
                text('case-both', 'Acme and ACME'),
                text('gizmo-once', 'Gizmo one'),
                text('gizmo-twice', 'Gizmo and gizmo'),
                text('nomatch', 'nothing here'),
                text('sprocket', 'Named after the term'),
                text('stamp', 'Lindon stamp'),
                ...[1, 2, 3, 4, 5].map(i => text(`slow${i}`, slowText)),
                text('quick-late', 'xaab'),
                text('gn-words', 'Gnome, gnome and GNOME'),
                text('gn-inside', 'Gnomes gnomish'),
                rich('gn-rich', '<p>Gnome, GNOME and gnome in the gnomery</p>'),
                text('tr-words', 'Troll, troll and TROLL'),
                rich('tr-rich', '<p>Trolls fear the Troll</p>')
            ]
        });
        addNodeTree(`/sites/${siteKey}/home`, {
            name: 'snr-batch-page', type: 'jnt:page',
            props: [
                {name: 'j:templateName', value: 'simple'},
                {name: 'jcr:title', language: 'en', value: 'aab page'},
                {name: 'jcr:description', language: 'en', value: slowText}
            ]
        });
        createTestUser(admin, `/sites/${siteKey}`, ['site-administrator']);
    });

    const uuidsOf = (...names: string[]): Cypress.Chainable<string[]> =>
        gqlOk(asRoot(), 'query U($paths: [String!]!) { jcr { nodesByPath(paths: $paths) { uuid } } }', {paths: names.map(name => `${folder}/${name}`)})
            .then(data => data.jcr.nodesByPath.map((node: {uuid: string}) => node.uuid));

    after(() => {
        deleteUser(admin.username);
        deleteTestSite(siteKey);
    });

    it('pages the results with limit and offset', () => {
        gqlOk(admin, SEARCH, {siteKey, term: 'widget', language: 'en', limit: 2}).then(first => {
            const page1 = first.searchAndReplace.searchNodes;
            expect(page1.nodes).to.have.length(2);
            expect(page1.truncated, 'more rows exist').to.eq(true);
            gqlOk(admin, SEARCH, {siteKey, term: 'widget', language: 'en', limit: 2, offset: 2}).then(second => {
                const page2 = second.searchAndReplace.searchNodes;
                expect(page2.nodes).to.have.length(1);
                expect(page2.truncated).to.eq(false);
                const paths = [...page1.nodes, ...page2.nodes].map((n: {path: string}) => n.path);
                expect(new Set(paths)).to.have.property('size', 3);
            });
        });
    });

    it('skips at most 10,000 rows', () => {
        gqlOk(admin, SEARCH, {siteKey, term: 'widget', language: 'en', offset: 10000})
            .its('searchAndReplace.searchNodes.nodes').should('have.length', 0);
        gql(admin, SEARCH, {siteKey, term: 'widget', language: 'en', offset: 10001}).then(body => {
            expect(body.errors, 'the offset is refused').to.have.length.greaterThan(0);
            expect(body.errors![0].message).to.contain('The offset is at most 10000');
        });
    });

    it('scans for parts of words only with PART_OF_WORD', () => {
        gqlOk(admin, SEARCH, {siteKey, term: 'zorblax', language: 'en'})
            .its('searchAndReplace.searchNodes.nodes').should('have.length', 0);
        gqlOk(admin, SEARCH, {siteKey, term: 'zorblax', language: 'en', wordMatch: 'PART_OF_WORD'})
            .its('searchAndReplace.searchNodes.nodes')
            .should(nodes => expect(nodes.map((n: {path: string}) => n.path)).to.deep.eq([`${folder}/partial`]));
    });

    it('scans for parts of words in the items of the content type filter, which read their own translation', () => {
        const pathsOf = (nodeTypes: string[]) => gqlOk(admin, SEARCH, {siteKey, term: 'zorblax', language: 'en', wordMatch: 'PART_OF_WORD', filters: {nodeTypes}})
            .its('searchAndReplace.searchNodes.nodes').then(nodes => nodes.map((n: {path: string}) => n.path));
        pathsOf(['jnt:text']).should('deep.eq', [`${folder}/partial`]);
        pathsOf(['jnt:bigText']).should('deep.eq', []);
    });

    it('counts in failedItems, and nowhere else, a selected item that cannot be previewed', () => {
        uuidOf(`${folder}/widget1`).then(uuid => {
            const properties = [...props(uuid, 'text'), ...props('00000000-0000-0000-0000-000000000000', 'text')];
            gqlOk(admin, PREVIEW_SUMMARY, {siteKey, properties, term: 'widget', replacement: 'Gadget', language: 'en'})
                .its('searchAndReplace.previewReplaceSummary').should('deep.eq', {occurrences: 1, properties: 1, items: 1, failedItems: 1});
        });
    });

    it('sums up only the occurrences that the replacement changes, as the preview counts them', () => {
        uuidOf(`${folder}/case-both`).then(bothUuid => {
            uuidOf(`${folder}/case-exact`).then(exactUuid => {
                const variables = {siteKey, properties: [...props(bothUuid, 'text'), ...props(exactUuid, 'text')], term: 'acme', replacement: 'Acme', language: 'en'};
                gqlOk(admin, PREVIEW, variables).its('searchAndReplace.previewReplace').should(previews => {
                    expect(previews[0].propertyPreviews[0].newValue, 'ACME only').to.eq('Acme and Acme');
                    expect(previews[1].propertyPreviews, 'Acme stays Acme').to.be.empty;
                });
                gqlOk(admin, PREVIEW_SUMMARY, variables)
                    .its('searchAndReplace.previewReplaceSummary').should('deep.eq', {occurrences: 1, properties: 1, items: 1, failedItems: 0});
            });
        });
    });

    it('keeps the case of the term when matchCase is asked: in the search, the preview and the replacement', () => {
        const pathsOf = (matchCase?: boolean) => gqlOk(admin, SEARCH, {siteKey, term: 'Acme', language: 'en', matchCase})
            .its('searchAndReplace.searchNodes.nodes')
            .then((nodes: Array<{path: string}>) => nodes.map(node => node.path).sort());
        const anyCase = [`${folder}/case-both`, `${folder}/case-exact`, `${folder}/case-upper`];
        pathsOf().should('deep.eq', anyCase);
        pathsOf(false).should('deep.eq', anyCase);
        pathsOf(true).should('deep.eq', [`${folder}/case-both`, `${folder}/case-exact`]);
        uuidOf(`${folder}/case-both`).then(uuid => {
            const variables = {siteKey, properties: props(uuid, 'text'), term: 'Acme', replacement: 'Initech', language: 'en', mode: 'EXACT_MATCH'};
            gqlOk(admin, PREVIEW, variables)
                .its('searchAndReplace.previewReplace.0.propertyPreviews.0.newValue').should('eq', 'Initech and ACME');
            gqlOk(admin, REPLACE, variables)
                .its('searchAndReplace.replaceInNodes.successfulNodes').should('deep.eq', [uuid]);
        });
        readProperty(`${folder}/case-both`, 'text', 'en').its('value').should('eq', 'Initech and ACME');
    });

    it('lists, previews and replaces whole words by default and with WHOLE_WORD, in the case of each hit, in plain and rich text', () => {
        const pathsOf = (wordMatch?: string) => gqlOk(admin, SEARCH, {siteKey, term: 'gnome', language: 'en', wordMatch})
            .its('searchAndReplace.searchNodes.nodes')
            .then((nodes: SearchNode[]) => nodes.filter(node => node.matchingProperties.some(match => match.replaceable)).map(node => node.path).sort());
        pathsOf('PART_OF_WORD').should('deep.eq', [`${folder}/gn-inside`, `${folder}/gn-rich`, `${folder}/gn-words`]);
        pathsOf().should('deep.eq', [`${folder}/gn-rich`, `${folder}/gn-words`]);
        pathsOf('WHOLE_WORD').should('deep.eq', [`${folder}/gn-rich`, `${folder}/gn-words`]);
        uuidsOf('gn-words', 'gn-inside', 'gn-rich').then(([words, inside, richText]) => {
            const variables = {siteKey, properties: [...props(words, 'text'), ...props(inside, 'text'), ...props(richText, 'text')],
                term: 'gnome', replacement: 'elf', language: 'en', wordMatch: 'WHOLE_WORD', replacementCase: 'KEEP_ORIGINAL'};
            gqlOk(admin, PREVIEW, {...variables, wordMatch: 'PART_OF_WORD'}).its('searchAndReplace.previewReplace.1.propertyPreviews.0.newValue')
                .should('eq', 'Elfs gnomish');
            gqlOk(admin, PREVIEW, variables).its('searchAndReplace.previewReplace').should(previews => {
                expect(previews.map((preview: any) => preview.propertyPreviews.map((property: any) => property.newValue))).to.deep.eq([
                    ['Elf, elf and ELF'], [], ['<p>Elf, ELF and elf in the gnomery</p>']
                ]);
            });
            gqlOk(admin, PREVIEW_SUMMARY, variables).its('searchAndReplace.previewReplaceSummary')
                .should('deep.eq', {occurrences: 6, properties: 2, items: 2, failedItems: 0});
            gqlOk(admin, REPLACE, variables).its('searchAndReplace.replaceInNodes').should(result => {
                expect(result.successfulNodes).to.have.members([words, richText]);
                expect(result.unchangedNodes).to.deep.eq([inside]);
                expect(result.totalPropertiesUpdated).to.eq(2);
            });
        });
        readProperty(`${folder}/gn-words`, 'text', 'en').its('value').should('eq', 'Elf, elf and ELF');
        readProperty(`${folder}/gn-inside`, 'text', 'en').its('value').should('eq', 'Gnomes gnomish');
        readProperty(`${folder}/gn-rich`, 'text', 'en').its('value').should('eq', '<p>Elf, ELF and elf in the gnomery</p>');
    });

    it('replaces the whole words in the case of the term only when matchCase and WHOLE_WORD are both asked', () => {
        gqlOk(admin, SEARCH, {siteKey, term: 'Troll', language: 'en', matchCase: true, wordMatch: 'WHOLE_WORD'}).its('searchAndReplace.searchNodes.nodes')
            .then((nodes: SearchNode[]) => nodes.map(node => node.path).sort())
            .should('deep.eq', [`${folder}/tr-rich`, `${folder}/tr-words`]);
        uuidsOf('tr-words', 'tr-rich').then(([words, richText]) => {
            const variables = {siteKey, properties: [...props(words, 'text'), ...props(richText, 'text')],
                term: 'Troll', replacement: 'Ogre', language: 'en', mode: 'EXACT_MATCH', wordMatch: 'WHOLE_WORD'};
            gqlOk(admin, PREVIEW, {...variables, wordMatch: 'PART_OF_WORD'}).its('searchAndReplace.previewReplace.1.propertyPreviews.0.newValue')
                .should('eq', '<p>Ogres fear the Ogre</p>');
            gqlOk(admin, PREVIEW_SUMMARY, variables).its('searchAndReplace.previewReplaceSummary')
                .should('deep.eq', {occurrences: 2, properties: 2, items: 2, failedItems: 0});
            gqlOk(admin, REPLACE, variables).its('searchAndReplace.replaceInNodes').should(result => {
                expect(result.successfulNodes).to.have.members([words, richText]);
                expect(result.totalPropertiesUpdated).to.eq(2);
            });
        });
        readProperty(`${folder}/tr-words`, 'text', 'en').its('value').should('eq', 'Ogre, troll and TROLL');
        readProperty(`${folder}/tr-rich`, 'text', 'en').its('value').should('eq', '<p>Trolls fear the Ogre</p>');
    });

    it('applies the content type and date filters on the server, to i18n matches too', () => {
        const countOf = (filters: Record<string, unknown>) => gqlOk(admin, SEARCH, {siteKey, term: 'widget', language: 'en', filters})
            .its('searchAndReplace.searchNodes.nodes.length');
        countOf({nodeType: 'jnt:text'}).should('eq', 3);
        countOf({nodeType: 'jnt:bigText'}).should('eq', 0);
        countOf({nodeTypes: ['jnt:bigText', 'jnt:text']}).should('eq', 3);
        countOf({createdAfter: '2000-01-01'}).should('eq', 3);
        countOf({createdAfter: '2999-01-01'}).should('eq', 0);
        countOf({modifiedBefore: '2000-01-01'}).should('eq', 0);
    });

    it('gives the last modification of the item, its own or its translation\'s, as an instant in UTC', () => {
        const stampPath = `${folder}/stamp`;
        const toSecond = (value: string) => new Date(value).toISOString().replace(/\.\d{3}Z$/, 'Z');
        const searchedDate = () => gqlOk(admin, `query Stamp($siteKey: String!) { searchAndReplace {
                searchNodes(siteKey: $siteKey, termToSearch: "Lindon", language: "en") { nodes { path lastModified } } } }`, {siteKey})
            .then(data => data.searchAndReplace.searchNodes.nodes.find((node: {path: string}) => node.path === stampPath).lastModified);
        const datesOf = () => readProperty(stampPath, 'jcr:lastModified').its('value').then((own: string) =>
            readProperty(`${stampPath}/j:translation_en`, 'jcr:lastModified').its('value').then((translated: string) => ({own, translated})));

        // A tag belongs to the item: its own date passes the date of its English text
        gqlOk(asRoot(), `mutation Tag($path: String!) { jcr { mutateNode(pathOrId: $path) {
            addMixins(mixins: ["jmix:tagged"]) mutateProperty(name: "j:tagList") { setValues(values: ["snr-stamp"]) } } } }`, {path: stampPath});
        datesOf().then(({own, translated}) => {
            expect(Date.parse(own) - Date.parse(translated), 'the tag a second or more after the text').to.be.at.least(1000);
            searchedDate().should('eq', toSecond(own));
        });

        // The seconds of the stamp: the next change of the text must fall in a later one
        cy.wait(1000);
        gqlOk(asRoot(), `mutation Text($path: String!) { jcr { mutateNode(pathOrId: $path) {
            mutateProperty(name: "text") { setValue(language: "en", value: "Lindon stamp, changed") } } } }`, {path: stampPath});
        datesOf().then(({own, translated}) => {
            expect(Date.parse(translated) - Date.parse(own), 'the text a second or more after the tag').to.be.at.least(1000);
            searchedDate().should('eq', toSecond(translated));
        });
    });

    it('refuses a content type filter that names no registered type, before it reads any hit', () => {
        ['foo:bar', 'jnt:noSuchType'].forEach(nodeType => {
            gql(admin, SEARCH, {siteKey, term: 'widget', language: 'en', filters: {nodeTypes: ['jnt:text', nodeType]}}).then(body => {
                expect(body.errors, `${nodeType} is refused`).to.have.length.greaterThan(0);
                expect(body.errors![0].message).to.contain(`Unknown content type: ${nodeType}`);
            });
        });
    });

    it('keeps the results at the path of the path filter, the item at that path included, or below it, and refuses a path outside the site', () => {
        const pathsOf = (path: string) => gqlOk(admin, SEARCH, {siteKey, term: 'widget', language: 'en', filters: {path}})
            .its('searchAndReplace.searchNodes.nodes')
            .then((nodes: Array<{path: string}>) => nodes.map(node => node.path).sort());
        pathsOf(folder).should('deep.eq', [`${folder}/widget1`, `${folder}/widget2`, `${folder}/widget3`]);
        pathsOf(`${folder}/widget2/`).should('deep.eq', [`${folder}/widget2`]);
        gqlOk(admin, SEARCH, {siteKey, term: 'sprocket', language: 'en'}).its('searchAndReplace.searchNodes.nodes')
            .should((nodes: SearchNode[]) => expect(matchesOf(nodes, `${folder}/sprocket`).map(match => match.name), 'a match on the item, none below it').to.deep.eq(['j:nodename']));
        gqlOk(admin, SEARCH, {siteKey, term: 'sprocket', language: 'en', filters: {path: `${folder}/sprocket`}}).its('searchAndReplace.searchNodes.nodes')
            .should((nodes: SearchNode[]) => expect(nodes.map(node => node.path)).to.deep.eq([`${folder}/sprocket`]));
        pathsOf(`/sites/${siteKey}/home`).should('deep.eq', []);
        const refusal = (path: string, message: string) => gql(admin, SEARCH, {siteKey, term: 'widget', language: 'en', filters: {path}})
            .then(body => {
                expect(body.errors, `${path} is refused`).to.have.length.greaterThan(0);
                expect(body.errors![0].message).to.contain(message);
            });
        refusal(`/sites/${siteKey}-other/contents`, 'must be in the site');
        refusal('/sites', 'must be in the site');
        refusal(`${folder}/../../..`, 'Invalid path filter');
        refusal(`${folder}/missing`, 'names no item of the site');
        refusal(`${folder}/bad[`, 'names no item of the site');
        refusal(`${folder}/foo:bar`, 'names no item of the site');
    });

    it('shows a match written with other accents as found but not replaceable, and previews no change', () => {
        gqlOk(admin, SEARCH, {siteKey, term: 'cafe', language: 'en'}).then(data => {
            const [match] = matchesOf(data.searchAndReplace.searchNodes.nodes, `${folder}/accent`);
            expect(match.replaceable, 'replace does not fold accents').to.eq(false);
            expect(match.notReplaceableReason).to.eq('DIFFERENT_SPELLING');
        });
        uuidOf(`${folder}/accent`).then(uuid => {
            gqlOk(admin, PREVIEW, {siteKey, properties: props(uuid, 'text'), term: 'cafe', replacement: 'bar', language: 'en'})
                .its('searchAndReplace.previewReplace.0.propertyPreviews').should('have.length', 0);
        });
    });

    it('previews every selected item and reports the unreadable one instead of failing', () => {
        uuidOf(`${folder}/widget1`).then(uuid => {
            const properties = [...props(uuid, 'text'), ...props('00000000-0000-0000-0000-000000000000', 'text')];
            gqlOk(admin, PREVIEW, {siteKey, properties, term: 'widget', replacement: 'Gadget', language: 'en'})
                .its('searchAndReplace.previewReplace')
                .should(previews => {
                    expect(previews).to.have.length(2);
                    expect(previews[0].propertyPreviews[0].newValue).to.eq('Gadget one');
                    expect(previews[0].error).to.be.null;
                    expect(previews[1].error).to.contain('Node not found in site');
                });
        });
        readProperty(`${folder}/widget1`, 'text', 'en').its('value').should('eq', 'Widget one');
    });

    it('saves each item on its own: an item that fails after a change of another property leaves nothing behind, the others are kept', () => {
        uuidOf(pagePath).then(pageUuid => {
            uuidOf(`${folder}/quick`).then(quickUuid => {
                uuidOf(`${folder}/nomatch`).then(noMatchUuid => {
                    const started = Date.now();
                    gqlOk(admin, REPLACE, {
                        siteKey, term: slowRegex, replacement: 'z', language: 'en', mode: 'REGEX', wordMatch: 'PART_OF_WORD',
                        properties: [...props(pageUuid, 'jcr:title', 'jcr:description'), ...props(quickUuid, 'text'), ...props(noMatchUuid, 'text')]
                    }).its('searchAndReplace.replaceInNodes').should(result => {
                        expect(result.failedNodes).to.deep.eq([pageUuid]);
                        expect(result.errors[0].message).to.contain('regular expression');
                        expect(result.errors[0].nodePath).to.eq(pagePath);
                        expect(result.successfulNodes).to.deep.eq([quickUuid]);
                        expect(result.unchangedNodes).to.deep.eq([noMatchUuid]);
                        expect(Date.now() - started, 'the time limit stopped the pattern').to.be.lessThan(15000);
                    });
                });
            });
        });
        readProperty(pagePath, 'jcr:title', 'en').its('value').should('eq', 'aab page');
        readProperty(`${folder}/quick`, 'text', 'en').its('value').should('eq', 'xz');
    });

    it('gives a regular expression 2 seconds on one value and 10 seconds on the values of one call', () => {
        const uuids: string[] = [];
        [1, 2, 3, 4, 5].forEach(i => uuidOf(`${folder}/slow${i}`).then(uuid => uuids.push(uuid)));
        uuidOf(`${folder}/quick-late`).then(uuid => uuids.push(uuid));
        cy.then(() => {
            const properties = uuids.flatMap(uuid => props(uuid, 'text'));
            const started = Date.now();
            gqlOk(admin, PREVIEW, {siteKey, properties, term: slowRegex, replacement: 'z', language: 'en', mode: 'REGEX', wordMatch: 'PART_OF_WORD'})
                .its('searchAndReplace.previewReplace').should(previews => {
                    expect(previews).to.have.length(6);
                    expect(previews[0].error).to.contain('2000 ms on one value');
                    // Five values of 2 seconds spend the time of the call: the last item, quick on its own, gets none
                    expect(previews[5].error).to.contain('10000 ms on the values of this call');
                    expect(previews[5].propertyPreviews).to.be.empty;
                    expect(Date.now() - started, 'the call stopped at its time limit').to.be.lessThan(20000);
                });
        });
        // A call of its own has its own time
        uuidOf(`${folder}/quick-late`).then(uuid => {
            gqlOk(admin, PREVIEW, {siteKey, properties: props(uuid, 'text'), term: slowRegex, replacement: 'z', language: 'en', mode: 'REGEX', wordMatch: 'PART_OF_WORD'})
                .its('searchAndReplace.previewReplace.0.propertyPreviews.0.newValue').should('eq', 'xz');
        });
    });

    it('leaves an item unchanged when the replacement would make its text too long, and replaces the others', () => {
        // About 6,000 characters: once fits in a short text, twice is more than such a text may gain
        const replacement = 'Gadget '.repeat(858);
        uuidOf(`${folder}/gizmo-once`).then(onceUuid => {
            uuidOf(`${folder}/gizmo-twice`).then(twiceUuid => {
                const variables = {siteKey, properties: [...props(onceUuid, 'text'), ...props(twiceUuid, 'text')], term: 'gizmo', replacement, language: 'en'};
                gqlOk(admin, PREVIEW, variables).its('searchAndReplace.previewReplace').should(previews => {
                    expect(previews[0].propertyPreviews[0].newValue).to.eq(`${replacement} one`);
                    expect(previews[1].propertyPreviews).to.be.empty;
                    expect(previews[1].error).to.contain('longer than');
                });
                gqlOk(admin, PREVIEW_SUMMARY, variables)
                    .its('searchAndReplace.previewReplaceSummary').should('deep.eq', {occurrences: 1, properties: 1, items: 1, failedItems: 1});
                gqlOk(admin, REPLACE, variables).its('searchAndReplace.replaceInNodes').should(result => {
                    expect(result.successfulNodes).to.deep.eq([onceUuid]);
                    expect(result.failedNodes).to.deep.eq([twiceUuid]);
                    expect(result.errors[0].message).to.contain('longer than');
                });
            });
        });
        readProperty(`${folder}/gizmo-twice`, 'text', 'en').its('value').should('eq', 'Gizmo and gizmo');
        readProperty(`${folder}/gizmo-once`, 'text', 'en').its('value').should('eq', `${'Gadget '.repeat(858)} one`);
    });

    it('refuses a batch above 200 items', () => {
        const properties = Array.from({length: 201}, (_, i) => props(`00000000-0000-0000-0000-${String(i).padStart(12, '0')}`, 'text')).flat();
        gql(admin, REPLACE, {siteKey, properties, term: 'widget', replacement: 'x', language: 'en'})
            .then(body => {
                expect(body.errors, 'the batch is refused').to.have.length.greaterThan(0);
                expect(body.errors![0].message).to.contain('At most 200 nodes');
            });
        readProperty(`${folder}/widget2`, 'text', 'en').its('value').should('eq', 'Widget two');
    });
});
