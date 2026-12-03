import {deleteUser} from '@jahia/cypress';
import {
    PREVIEW,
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
    // The term is in the name, so in the hidden j:nodename and j:fullpath too
    const richPath = `/sites/${siteKey}/contents/snr/acme-rich`;
    const richEn = '<p>Acme sells <a href="https://acme.example/acme" title="acme">Acme tools</a></p><!-- acme -->';
    const richFr = '<p>Le café Acme</p>';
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
            }]
        });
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
            const flags = Object.fromEntries(rich.matchingProperties.map((m: {name: string; replaceable: boolean}) => [m.name, m.replaceable]));
            expect(flags, 'text is replaceable, tags are not, j:nodename and j:fullpath are not listed').to.deep.eq({text: true, 'j:tagList': false});
            const tags = rich.matchingProperties.find((m: {name: string}) => m.name === 'j:tagList');
            expect(tags.notReplaceableReason).to.eq('NOT_A_TEXT_FIELD');
        });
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
});
