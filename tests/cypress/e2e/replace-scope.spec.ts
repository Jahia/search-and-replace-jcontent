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
    props,
    readProperty,
    uuidOf
} from '../support/snr';

/**
 * What a replacement changes: the properties the editor selected, each named with the item that holds
 * it, and only the text an editor writes (text fields; in rich text, the text between tags). The search
 * lists one match per property, on the item that holds it. Runs as a site administrator, so this is
 * also the happy path of the API. The same flow through the jContent app is ui-flow.spec.ts.
 */
describe('Search and replace - selected properties and text fields', () => {
    const siteKey = 'snr-scope';
    const pagePath = `/sites/${siteKey}/home/snr-page`;
    const introPath = `${pagePath}/main/intro`;
    const childPath = `${pagePath}/snr-child`;
    // The term is in the name, so in the hidden j:nodename too
    const richPath = `/sites/${siteKey}/contents/snr/acme-rich`;
    const richEn = '<p>Acme sells <a href="https://acme.example/acme" title="acme">Acme tools</a></p><!-- acme -->';
    const richFr = '<p>Le café Acme</p>';
    // An editor reads "L'agence a 39 ans : 39 agences."
    const agesPath = `/sites/${siteKey}/contents/snr/ages`;
    const agesEn = '<p>L&#39;agence a 39 ans&nbsp;: 39 agences.</p>';
    // Found by the system name or the title only, and items that refer to them, which the index never finds
    const officesPath = `/sites/${siteKey}/contents/offices`;
    const agencyPath = `${officesPath}/agence-paris`;
    const agencyFolderPath = `${officesPath}/agence-docs`;
    const lyonPath = `/sites/${siteKey}/contents/team/lyon`;
    const linksPath = `/sites/${siteKey}/contents/links`;
    const admin: TestUser = {username: 'snr-scope-admin', password: 'snrAdmin1234'};

    const namesOf = (nodes: Array<{path: string; matchingProperties: Array<{name: string}>}>, path: string) => {
        const node = nodes.find(n => n.path === path);
        expect(node, `${path} is a result`).to.exist;
        return node!.matchingProperties.map(m => m.name);
    };

    before(() => {
        createTestSite(siteKey);
        addNodeTree(`/sites/${siteKey}/home`, {
            name: 'snr-page', type: 'jnt:page',
            props: [
                {name: 'j:templateName', value: 'simple'},
                {name: 'jcr:title', language: 'en', value: 'Acme page'},
                {name: 'jcr:description', language: 'en', value: 'All about Acme'}
            ],
            children: [
                {name: 'main', primaryNodeType: 'jnt:contentList', children: [
                    {name: 'intro', primaryNodeType: 'jnt:bigText', properties: [{name: 'text', language: 'en', value: '<p>Acme intro</p>'}]}
                ]},
                {name: 'snr-child', primaryNodeType: 'jnt:page', properties: [
                    {name: 'j:templateName', value: 'simple'},
                    {name: 'jcr:title', language: 'en', value: 'Child about Acme'}
                ]}
            ]
        });
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'snr', type: 'jnt:contentFolder',
            children: [{
                name: 'acme-rich', primaryNodeType: 'jnt:bigText', mixins: ['jmix:tagged'],
                properties: [
                    {name: 'text', language: 'en', value: richEn},
                    {name: 'text', language: 'fr', value: richFr},
                    {name: 'j:tagList', values: ['acme']}
                ]
            }, {
                name: 'ages', primaryNodeType: 'jnt:bigText', properties: [{name: 'text', language: 'en', value: agesEn}]
            }]
        });
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'offices', type: 'jnt:contentFolder',
            children: [
                {name: 'agence-paris', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'Our office in Paris'}]},
                {name: 'agence-docs', primaryNodeType: 'jnt:contentFolder', children: [
                    // An import writes the hidden j:fullpath, which holds the name of each parent, as on Digitall
                    {name: 'leaflet', primaryNodeType: 'jnt:text', properties: [
                        {name: 'text', language: 'en', value: 'A leaflet of the agence'},
                        {name: 'j:fullpath', value: `${agencyFolderPath}/leaflet`}
                    ]}
                ]}
            ]
        });
        // A content reference points to droppable content only, not to a page
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'team', type: 'jnt:contentFolder',
            children: [{name: 'lyon', primaryNodeType: 'jnt:mainContent', properties: [{name: 'jcr:title', language: 'en', value: 'Agence Lyon'}]}]
        });
        uuidOf(agencyPath).then(agencyUuid => uuidOf(lyonPath).then(lyonUuid => addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'links', type: 'jnt:contentFolder',
            children: [
                {name: 'by-name', primaryNodeType: 'jnt:contentReference', properties: [{name: 'j:node', value: agencyUuid, type: 'WEAKREFERENCE'}]},
                {name: 'by-title', primaryNodeType: 'jnt:contentReference', properties: [{name: 'j:node', value: lyonUuid, type: 'WEAKREFERENCE'}]}
            ]
        })));
        createTestUser(admin, `/sites/${siteKey}`, ['site-administrator']);
    });

    after(() => {
        deleteUser(admin.username);
        deleteTestSite(siteKey);
    });

    it('lists one match per property, on the item that holds it, and no hidden property', () => {
        gqlOk(admin, SEARCH, {siteKey, term: 'acme', language: 'en'}).then(data => {
            const nodes = data.searchAndReplace.searchNodes.nodes;
            expect(namesOf(nodes, pagePath), 'the page lists its own properties').to.have.members(['jcr:title', 'jcr:description']);
            expect(namesOf(nodes, introPath), 'the content of an area is an item of its own').to.deep.eq(['text']);
            expect(namesOf(nodes, childPath), 'a sub-page is an item of its own').to.deep.eq(['jcr:title']);

            const rich = nodes.find((n: {path: string}) => n.path === richPath);
            const reasons = Object.fromEntries(rich.matchingProperties.map((m: {name: string; notReplaceableReason: string | null}) => [m.name, m.notReplaceableReason]));
            expect(reasons, 'text is replaceable, tags are not, the system name is a row, j:fullpath is not listed')
                .to.deep.eq({text: null, 'j:tagList': 'NOT_A_TEXT_FIELD', 'j:nodename': 'SYSTEM_NAME'});
        });
    });

    it('lists the system name and the references to an item whose system name or title holds the term, never replaceable', () => {
        const rowsOf = (nodes: Array<{path: string; matchingProperties: Array<Record<string, unknown>>}>, path: string) =>
            nodes.find(node => node.path === path)?.matchingProperties;
        const row = (name: string, value: string, notReplaceableReason: string) => ({name, label: name, value, replaceable: false, notReplaceableReason});
        gqlOk(admin, SEARCH, {siteKey, term: 'agence', language: 'en'}).its('searchAndReplace.searchNodes.nodes').should(nodes => {
            expect(rowsOf(nodes, agencyPath), 'found by its system name').to.deep.eq([row('j:nodename', 'agence-paris', 'SYSTEM_NAME')]);
            expect(rowsOf(nodes, agencyFolderPath), 'a folder by its name').to.deep.eq([row('j:nodename', 'agence-docs', 'SYSTEM_NAME')]);
            expect(rowsOf(nodes, `${agencyFolderPath}/leaflet`)?.map(match => match.name), 'the name of a parent adds no row to its child')
                .to.deep.eq(['text']);
            expect(rowsOf(nodes, `${linksPath}/by-name`), 'a reference to an item whose name holds the term')
                .to.deep.eq([row('j:node', agencyPath, 'REFERENCE')]);
            expect(rowsOf(nodes, `${linksPath}/by-title`), 'a reference to an item whose title holds the term, with its title and path')
                .to.deep.eq([row('j:node', `Agence Lyon (${lyonPath})`, 'REFERENCE')]);
        });
        // The path filter keeps the references in its path, even when the item they point to is outside it
        gqlOk(admin, SEARCH, {siteKey, term: 'agence', language: 'en', filters: {path: linksPath}})
            .its('searchAndReplace.searchNodes.nodes')
            .should(nodes => expect(nodes.map((n: {path: string}) => n.path)).to.have.members([`${linksPath}/by-name`, `${linksPath}/by-title`]));
        gqlOk(admin, SEARCH, {siteKey, term: 'agence', language: 'en', filters: {path: officesPath}})
            .its('searchAndReplace.searchNodes.nodes')
            .should(nodes => expect(nodes.map((n: {path: string}) => n.path)).to.have.members([agencyPath, agencyFolderPath, `${agencyFolderPath}/leaflet`]));
    });

    it('previews the selected properties, one preview per item, without writing them', () => {
        uuidOf(pagePath).then(pageUuid => {
            uuidOf(introPath).then(introUuid => {
                gqlOk(admin, PREVIEW, {
                    siteKey, properties: [...props(pageUuid, 'jcr:title'), ...props(introUuid, 'text')],
                    term: 'acme', replacement: 'Globex', language: 'en'
                }).its('searchAndReplace.previewReplace').should(previews => {
                    expect(previews.map((p: {nodeUuid: string}) => p.nodeUuid)).to.deep.eq([pageUuid, introUuid]);
                    expect(previews[0].propertyPreviews.map((p: {name: string}) => p.name), 'the unselected description is not previewed')
                        .to.deep.eq(['jcr:title']);
                    expect(previews[0].propertyPreviews[0].newValue).to.eq('Globex page');
                    expect(previews[1].propertyPreviews[0].newValue).to.eq('<p>Globex intro</p>');
                });
            });
        });
        readProperty(pagePath, 'jcr:title', 'en').its('value').should('eq', 'Acme page');
    });

    it('replaces the selected properties only: not the other properties of the item, its areas or its sub-pages', () => {
        uuidOf(pagePath).then(uuid => {
            gqlOk(admin, REPLACE, {siteKey, properties: props(uuid, 'jcr:description'), term: 'acme', replacement: 'Globex', language: 'en'})
                .its('searchAndReplace.replaceInNodes')
                .should(result => {
                    expect(result.failedNodes).to.be.empty;
                    expect(result.successfulNodes).to.deep.eq([uuid]);
                    expect(result.totalPropertiesUpdated).to.eq(1);
                });
        });
        readProperty(pagePath, 'jcr:description', 'en').its('value').should('eq', 'All about Globex');
        readProperty(pagePath, 'jcr:title', 'en').its('value').should('eq', 'Acme page');
        readProperty(introPath, 'text', 'en').its('value').should('eq', '<p>Acme intro</p>');
        readProperty(childPath, 'jcr:title', 'en').its('value').should('eq', 'Child about Acme');
    });

    it('changes nothing in a property that is not a text field, even when it is named', () => {
        uuidOf(`${linksPath}/by-name`).then(uuid => {
            gqlOk(admin, REPLACE, {siteKey, properties: props(uuid, 'j:node', 'j:nodename'), term: 'agence', replacement: 'Globex', language: 'en'})
                .its('searchAndReplace.replaceInNodes.unchangedNodes').should('deep.eq', [uuid]);
        });
        uuidOf(agencyPath).then(uuid => readProperty(`${linksPath}/by-name`, 'j:node').its('value').should('eq', uuid));
        uuidOf(richPath).then(uuid => {
            gqlOk(admin, REPLACE, {siteKey, properties: props(uuid, 'j:tagList', 'j:nodename'), term: 'acme', replacement: 'Globex', language: 'en'})
                .its('searchAndReplace.replaceInNodes')
                .should(result => {
                    expect(result.unchangedNodes).to.deep.eq([uuid]);
                    expect(result.totalPropertiesUpdated).to.eq(0);
                });
        });
        readProperty(richPath, 'j:tagList').its('values').should('deep.eq', ['acme']);
        readProperty(richPath, 'text', 'en').its('value').should('eq', richEn);
    });

    it('replaces the text of rich text only, in the chosen language only', () => {
        uuidOf(richPath).then(uuid => {
            gqlOk(admin, REPLACE, {siteKey, properties: props(uuid, 'text', 'j:tagList'), term: 'acme', replacement: 'Globex', language: 'en'})
                .its('searchAndReplace.replaceInNodes.totalPropertiesUpdated').should('eq', 1);
        });
        readProperty(richPath, 'text', 'en').its('value')
            .should('eq', '<p>Globex sells <a href="https://acme.example/acme" title="acme">Globex tools</a></p><!-- acme -->');
        readProperty(richPath, 'text', 'fr').its('value').should('eq', richFr);
        readProperty(richPath, 'j:tagList').its('values').should('deep.eq', ['acme']);
    });

    it('never replaces a part of a character reference of rich text', () => {
        readProperty(agesPath, 'text', 'en').its('value').should('eq', agesEn);
        // A match inside "&nbsp;" only is listed, but not replaceable
        gqlOk(admin, SEARCH, {siteKey, term: 'nbsp', language: 'en', deepSearch: true}).then(data => {
            const ages = data.searchAndReplace.searchNodes.nodes.find((n: {path: string}) => n.path === agesPath);
            expect(ages.matchingProperties[0].notReplaceableReason).to.eq('DIFFERENT_SPELLING');
        });
        uuidOf(agesPath).then(uuid => {
            const variables = {siteKey, properties: props(uuid, 'text'), term: '39', replacement: '40', language: 'en'};
            gqlOk(admin, PREVIEW_SUMMARY, variables).its('searchAndReplace.previewReplaceSummary.occurrences').should('eq', 2);
            gqlOk(admin, REPLACE, variables).its('searchAndReplace.replaceInNodes.totalPropertiesUpdated').should('eq', 1);
        });
        readProperty(agesPath, 'text', 'en').its('value').should('eq', '<p>L&#39;agence a 40 ans&nbsp;: 40 agences.</p>');
    });

    it('refuses a translation node named as an item, so a request writes in its own language only', () => {
        readProperty(richPath, 'text', 'en').its('value').then(englishBefore => {
            uuidOf(`${richPath}/j:translation_fr`).then(uuid => {
                const variables = {siteKey, properties: props(uuid, 'text'), term: 'acme', replacement: 'Initech', language: 'en'};
                gqlOk(admin, PREVIEW, variables).its('searchAndReplace.previewReplace.0').should(preview => {
                    expect(preview.error).to.contain('Node not found in site');
                    expect(preview.propertyPreviews).to.deep.eq([]);
                });
                gqlOk(admin, REPLACE, variables).its('searchAndReplace.replaceInNodes').should(result => {
                    expect(result.failedNodes).to.deep.eq([uuid]);
                    expect(result.errors[0].message).to.contain('Node not found in site');
                    expect(result.totalPropertiesUpdated).to.eq(0);
                });
            });
            // Written through the French translation, the French text replaced would land in English
            readProperty(richPath, 'text', 'en').its('value').should('eq', englishBefore);
            readProperty(richPath, 'text', 'fr').its('value').should('eq', richFr);
        });
    });
});
