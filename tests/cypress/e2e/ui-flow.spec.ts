import {Dropdown, createSite, deleteUser, getComponentByAttr} from '@jahia/cypress';
import {TEMPLATE_SET, TestUser, addNodeTree, asRoot, createTestSite, createTestUser, deleteTestSite, gqlOk, readProperty, uuidOf} from '../support/snr';
import {clickWithPointer, movePointerAway, movePointerOver} from '../support/pointer';
import {answerWithError, GraphqlOperation, numbers, operationOf, pagination, resultsBox, search, showColumns} from '../support/ui';

// Rich text an editor could save: a handler, a javascript: link inside SVG, a style attribute
const HOSTILE_HTML = '<p style="position:fixed;inset:0">Quokka <img src="x" onerror="window.snrXss=1">'
    + '<svg><a xlink:href="javascript:window.snrXss=2"><text>link</text></a></svg> facts</p>';

const PAGER_ITEMS = numbers(25);

const RICH_BETTONG = '<p class="bettong">Bettong <a href="https://example.com/bettong">bettong</a> nest</p>';

const previewedProperties = (body: GraphqlOperation | GraphqlOperation[]) => operationOf(body, 'PreviewReplaceQuery')?.variables?.properties || [];

const previewedItems = (body: GraphqlOperation | GraphqlOperation[]): string[] => [...new Set(previewedProperties(body).map(property => property.nodeUuid))];

describe('Search and replace - jContent app', () => {
    const siteKey = 'snr-ui';
    const pagePath = `/sites/${siteKey}/home/snr-page`;
    const childPath = `${pagePath}/snr-child`;
    const deepFolders = ['snr-folder-with-a-long-name-for-the-path', 'a-second-folder-with-a-long-name-inside'];
    const deepPath = `/sites/${siteKey}/contents/${deepFolders.join('/')}/monotreme`;
    const admin: TestUser = {username: 'snr-ui-admin', password: 'snrAdmin1234'};
    const editor: TestUser = {username: 'snr-ui-editor', password: 'snrEditor1234'};
    const frenchAdmin: TestUser = {username: 'snr-ui-admin-fr', password: 'snrAdmin1234'};
    const bareSiteKey = 'snr-ui-bare';
    const lizardPath = (number: string) => `/sites/${siteKey}/contents/snr/lizard-${number}`;
    const marsupialPath = `/sites/${siteKey}/home/snr-marsupial`;
    const richPath = `/sites/${siteKey}/contents/snr/rich-marsupial`;

    before(() => {
        createTestSite(siteKey);
        addNodeTree(`/sites/${siteKey}/home`, {
            name: 'snr-page', type: 'jnt:page',
            props: [
                {name: 'j:templateName', value: 'simple'},
                {name: 'jcr:title', language: 'en', value: 'Globex page'},
                {name: 'jcr:description', language: 'en', value: 'All about Globex'}
            ],
            children: [
                {name: 'snr-child', primaryNodeType: 'jnt:page', properties: [
                    {name: 'j:templateName', value: 'simple'},
                    {name: 'jcr:title', language: 'en', value: 'Child about Globex'}
                ]}
            ]
        });
        addNodeTree(`/sites/${siteKey}/home`, {
            name: 'snr-marsupial', type: 'jnt:page',
            props: [
                {name: 'j:templateName', value: 'simple'},
                {name: 'jcr:title', language: 'en', value: 'Bettong page'},
                {name: 'jcr:description', language: 'en', value: 'The bettong digs; a Bettong eats truffles'}
            ]
        });
        addNodeTree(`/sites/${siteKey}/home`, {
            name: 'snr-quokka', type: 'jnt:page',
            props: [
                {name: 'j:templateName', value: 'simple'},
                {name: 'jcr:title', language: 'en', value: 'Quokka page'},
                {name: 'jcr:description', language: 'en', value: 'All about the quokka'}
            ]
        });
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'snr', type: 'jnt:contentFolder',
            children: [
                {name: 'accent', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'Le Café du coin'}]},
                {name: 'hostile', primaryNodeType: 'jnt:bigText', properties: [{name: 'text', language: 'en', value: HOSTILE_HTML}]},
                {name: 'sort-zebra', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'Zebra wombat'}]},
                {name: 'sort-aardvark', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'Aardvark wombat'}]},
                {name: 'case-title', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'Quasar lights, quasar dust'}]},
                {name: 'case-lower', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'a quasar far away'}]},
                {name: 'option-title', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'Nebula clouds'}]},
                {name: 'option-lower', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'a nebula of gas'}]},
                {name: 'word-plural', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'The Dwarves of Erebor'}]},
                {name: 'word-alone', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'a dwarve alone'}]},
                {name: 'word-both', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'A dwarve among the Dwarves'}]},
                {name: 'keep-case', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'Glider, GLIDER and glider'}]},
                {name: 'apostrophe-straight', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: "Numbat's den"}]},
                {name: 'apostrophe-typographic', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'Numbat’s tail'}]},
                {name: 'language-sings', primaryNodeType: 'jnt:text', properties: [
                    {name: 'text', language: 'en', value: 'A lyrebird sings'}, {name: 'text', language: 'fr', value: 'Un lyrebird chante'}
                ]},
                {name: 'language-dances', primaryNodeType: 'jnt:text', properties: [
                    {name: 'text', language: 'en', value: 'A lyrebird dances'}, {name: 'text', language: 'fr', value: 'Un émeu court'}
                ]},
                {name: 'howl', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'Dingo howls at night'}]},
                {name: 'rich-marsupial', primaryNodeType: 'jnt:bigText', properties: [{name: 'text', language: 'en', value: RICH_BETTONG}]},
                {name: 'long-name', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: `The bilby ${'digs long burrows in the red sand of the desert, '.repeat(8)}`}]},
                {name: 'late-match', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: `${'Red sand covers the plain. '.repeat(8)}A dunnart hides under a rock.`}]},
                {name: 'lizard-1', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'Gecko one'}]},
                {name: 'lizard-2', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'Gecko two'}]},
                {name: 'den', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'Quoll den'}]},
                {name: 'finish', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'A lux finish'}]},
                {name: 'villa', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'A luxe villa'}]},
                {name: 'manor', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'A luxury manor'}]},
                {name: 'room', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'A deluxe room'}]},
                {name: 'lamp', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'A lux lamp, a luxe shade'}]}
            ]
        });
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: deepFolders[0], type: 'jnt:contentFolder',
            children: [{name: deepFolders[1], primaryNodeType: 'jnt:contentFolder', children: [
                {name: 'monotreme', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'Platypus eggs'}]}
            ]}]
        });
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'pager', type: 'jnt:contentFolder',
            children: PAGER_ITEMS.map(number => ({
                name: `bird-${number}`, primaryNodeType: 'jnt:mainContent',
                properties: [
                    {name: 'jcr:title', language: 'en', value: `Kiwi bird ${number}`},
                    {name: 'body', language: 'en', value: `<p>Kiwi nest ${number}</p>`}
                ]
            }))
        });
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'offices', type: 'jnt:contentFolder',
            children: [{name: 'agence-paris', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'Our office in Paris'}]}]
        });
        uuidOf(`/sites/${siteKey}/contents/offices/agence-paris`).then(uuid => addNodeTree(`/sites/${siteKey}/contents/offices`, {
            name: 'office-link', type: 'jnt:contentReference', props: [{name: 'j:node', value: uuid, type: 'WEAKREFERENCE'}]
        }));
        // A home page, whose parent is the site, and a media folder, found by their title and system name
        gqlOk(asRoot(), `mutation HomeTitle($path: String!) { jcr { mutateNode(pathOrId: $path) {
            mutateProperty(name: "jcr:title") { setValue(language: "en", value: "Echidna home") } } } }`, {path: `/sites/${siteKey}/home`});
        addNodeTree(`/sites/${siteKey}/files`, {
            name: 'snr-media', type: 'jnt:folder',
            children: [{name: 'emu-photos', primaryNodeType: 'jnt:folder'}]
        });
        createTestUser(admin, `/sites/${siteKey}`, ['site-administrator']);
        createTestUser(editor, `/sites/${siteKey}`, ['editor']);
        createTestUser(frenchAdmin, `/sites/${siteKey}`, ['site-administrator'], [{name: 'preferredLanguage', value: 'fr'}]);
        deleteTestSite(bareSiteKey);
        createSite(bareSiteKey, {templateSet: TEMPLATE_SET, serverName: 'localhost', locale: 'en'});
    });

    // A back-office login holds a licence seat until its session expires (60 min): sign out.
    afterEach(() => cy.logout());

    after(() => {
        deleteUser(admin.username);
        deleteUser(editor.username);
        deleteUser(frenchAdmin.username);
        deleteTestSite(siteKey);
        deleteTestSite(bareSiteKey);
    });

    it('is listed in the Additional accordion of jContent, and adds no accordion', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible');
        cy.get('section.moonstone-accordionItem header[aria-controls="apps"]').parent('section')
            .find('[role="treeitem"][data-sel-role="SearchAndReplaceAction"]')
            .should('be.visible')
            .and('contain.text', 'Search & Replace');
        cy.get('section.moonstone-accordionItem header[aria-controls="contentToolsAccordion"]').should('not.exist');
    });

    it('lists no entry in the Additional accordion for an editor without the searchAndReplace permission, nor on a site without the module', () => {
        const expectOtherAppsOnly = (key: string) => {
            cy.visit(`/jahia/jcontent/${key}/en/pages`);
            cy.get('section.moonstone-accordionItem header[aria-controls="apps"]').click();
            cy.get('section.moonstone-accordionItem header[aria-controls="apps"]').parent('section').find('[role="treeitem"]')
                .should('have.length.greaterThan', 0)
                .and($entries => expect([...$entries].map(entry => entry.dataset.selRole)).to.not.include('SearchAndReplaceAction'));
        };
        cy.login(editor.username, editor.password);
        expectOtherAppsOnly(siteKey);
        cy.visit('/cms/logout', {failOnStatusCode: false});
        cy.login();
        expectOtherAppsOnly(bareSiteKey);
    });

    it('starts the search language on the language of the switcher, follows the switcher, and may differ from it', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/fr/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible');
        cy.get('[aria-label="Content language"]').should('contain.text', '(fr)');
        getComponentByAttr(Dropdown, 'data-cm-role', 'language-switcher').select('English');
        cy.get('[aria-label="Content language"]').should('contain.text', '(en)');
        getComponentByAttr(Dropdown, 'aria-label', 'Content language').select('French (fr)');
        cy.get('[aria-label="Content language"]').should('contain.text', '(fr)');
        getComponentByAttr(Dropdown, 'data-cm-role', 'language-switcher').should('contain.text', 'en');
    });

    it('keeps the results and the selection when the language changes in the switcher or the list, and searches in the language of the list at Enter or Search', () => {
        const searches: Array<GraphqlOperation['variables']> = [];
        cy.intercept('POST', '**/modules/graphql', req => {
            const operation = operationOf(req.body, 'SearchNodesQuery');
            if (operation) {
                searches.push(operation.variables);
            }
        });
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/fr/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('lyrebird{enter}');
        cy.get('table tbody tr').should('have.length', 1).and('contain.text', 'Un lyrebird chante');
        cy.get('table tbody tr').first().find('input[type=checkbox]').click();
        getComponentByAttr(Dropdown, 'data-cm-role', 'language-switcher').select('English');
        cy.get('[aria-label="Content language"]').should('contain.text', '(en)');
        cy.get('[data-snr-role="search-pending"]').should('be.visible').and('have.text', 'Click Search to apply the changes');
        cy.get('table tbody tr').should('have.length', 1).and('contain.text', 'Un lyrebird chante');
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
        cy.get('input[placeholder="Enter text to search for..."]').type('{enter}');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('[data-snr-role="selected-count"]').should('not.exist');
        cy.get('[data-snr-role="search-pending"]').should('not.exist');
        cy.contains('tr', 'A lyrebird dances').find('input[type=checkbox]').click();
        getComponentByAttr(Dropdown, 'aria-label', 'Content language').select('French (fr)');
        cy.get('[data-snr-role="search-pending"]').should('be.visible');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
        getComponentByAttr(Dropdown, 'aria-label', 'Content language').select('English (en)');
        cy.get('[data-snr-role="search-pending"]').should('not.exist');
        getComponentByAttr(Dropdown, 'aria-label', 'Content language').select('French (fr)');
        cy.get('[data-snr-role="search"]').click();
        cy.get('table tbody tr').should('have.length', 1).and('contain.text', 'Un lyrebird chante');
        cy.get('[data-snr-role="selected-count"]').should('not.exist');
        cy.wrap(searches).should(list => {
            expect(list.map(variables => [variables?.termToSearch, variables?.language])).to.deep.equal([
                ['lyrebird', 'fr'],
                ['lyrebird', 'en'],
                ['lyrebird', 'fr']
            ]);
        });
    });

    it('shows one row per matching property, and replaces the selected property only', () => {
        search(admin, siteKey, 'globex');
        cy.get('table tbody tr').should('have.length', 3);
        cy.contains('table thead th', 'Property').should('be.visible');
        cy.get('table tbody tr').filter(':contains("Globex page")').should('have.length', 2);
        cy.contains('tr', 'jcr:description').should('contain.text', 'Globex page').find('input[type=checkbox]').click();
        cy.contains('3 results').should('be.visible');
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type('Initech');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[role=dialog] [data-snr-role="preview-item"]').should('have.length', 1).as('item')
            .find('button[aria-expanded]').as('header')
            .should('have.attr', 'aria-expanded', 'false').and('have.text', 'Globex page Page 1 occurrence in 1 property');
        cy.get('@item').find('[data-snr-role="preview-item-path"]').should('have.text', pagePath).and('have.attr', 'title', pagePath);
        cy.get('[role=dialog]').contains('All about Initech').should('not.be.visible');
        cy.get('@header').click();
        cy.get('[role=dialog]').contains('All about Initech').should('be.visible');
        cy.get('@item').find('[data-snr-role="preview-property"]').children().first().should('have.text', 'Description (jcr:description)');
        cy.contains('[role=dialog]', 'Initech page').should('not.exist');
        cy.contains('[role=dialog]', 'Child about').should('not.exist');
        cy.get('[data-snr-role="run-replace"]').click();
        cy.contains('Replace completed successfully!').should('be.visible');
        readProperty(pagePath, 'jcr:description', 'en').its('value').should('eq', 'All about Initech');
        readProperty(pagePath, 'jcr:title', 'en').its('value').should('eq', 'Globex page');
        readProperty(childPath, 'jcr:title', 'en').its('value').should('eq', 'Child about Globex');
    });

    it('puts the Search button at the right end of the line of the filter bar, the last line of the search card, with no chip that sums up the search', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        const checkPlace = () => cy.get('section[aria-labelledby="snr-search-heading"]').should($card => {
            const button = $card.find('[data-snr-role="search"]')[0].getBoundingClientRect();
            const searchRow = $card.find('[data-snr-role="search-row"]')[0].getBoundingClientRect();
            const bar = $card.find('[data-snr-role="filter-bar"]')[0];
            const filterBar = bar.getBoundingClientRect();
            expect(($card[0].lastElementChild as HTMLElement).contains(bar), 'the filter bar on the last line of the card').to.equal(true);
            expect(button.top, 'on the line of the filter bar').to.be.lessThan(filterBar.bottom);
            expect(button.bottom, 'on the line of the filter bar').to.be.greaterThan(filterBar.top);
            expect(button.left, 'after the filter bar').to.be.at.least(filterBar.right);
            expect(Math.abs(searchRow.right - button.right), 'at the right edge').to.be.lessThan(2);
        });
        cy.get('[data-snr-role="search"]').should('be.visible').and('be.disabled').and('have.text', 'Search');
        checkPlace();
        cy.get('input[placeholder="Enter text to search for..."]').type('wombat');
        cy.get('[data-snr-role="search"]').should('be.enabled').click();
        cy.get('table tbody tr').should('have.length', 2);
        checkPlace();
        cy.get('section[aria-labelledby="snr-search-heading"] .moonstone-chip').should('not.exist');
    });

    it('finds and replaces the term in its case only once Match case, below the language list and the field, is checked', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').closest('[data-snr-role="search-row"]').should($row => {
            const row = $row[0].getBoundingClientRect();
            const items = [...$row[0].children].map(child => child.getBoundingClientRect());
            const gap = parseFloat(getComputedStyle($row[0]).columnGap);
            expect(items, 'language list and field').to.have.length(2);
            expect(($row[0].firstElementChild as HTMLElement).querySelector('input[placeholder="Enter text to search for..."]'), 'the language list first').to.equal(null);
            expect(items[1].top, 'on one line').to.eq(items[0].top);
            expect(items[0].right, 'the language list at the left').to.be.at.most(items[1].left);
            expect(items[1].width, 'the field takes the free width').to.be.closeTo(row.width - items[0].width - gap, 2);
        });
        cy.contains('label', 'Match case').next('[data-snr-role="word-match"]')
            .should('have.attr', 'aria-label', 'Find the term as').and('have.text', 'Whole word');
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('Quasar{enter}');
        cy.get('table tbody tr').should('have.length', 2);
        cy.contains('label', 'Match case').find('input[type=checkbox]').should('not.be.checked').click();
        cy.contains('label', 'Match case').find('input[type=checkbox]').should('be.checked');
        cy.get('[data-snr-role="search-pending"]').should('be.visible');
        cy.get('[data-snr-role="search"]').click();
        cy.get('table tbody tr').should('have.length', 1).and('contain.text', 'Quasar lights, quasar dust');
        cy.get('table tbody tr').first().find('input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type('Pulsar');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[data-snr-role="preview-summary"]').should('have.text', '1 occurrence in 1 property in 1 content item');
        cy.contains('[role=dialog] [data-snr-role="preview-item"] button', 'Quasar lights').should('have.text', 'Quasar lights, quasar dust Simple text 1 occurrence in 1 property');
        cy.contains('[role=dialog] [data-snr-role="preview-item"] button', 'Quasar lights').click();
        cy.get('[role=dialog]').contains('Pulsar lights, quasar dust').should('be.visible');
        cy.get('[data-snr-role="run-replace"]').click();
        cy.contains('Replace completed successfully!').should('be.visible');
        readProperty(`/sites/${siteKey}/contents/snr/case-title`, 'text', 'en').its('value').should('eq', 'Pulsar lights, quasar dust');
        readProperty(`/sites/${siteKey}/contents/snr/case-lower`, 'text', 'en').its('value').should('eq', 'a quasar far away');
    });

    it('keeps the results and the selection when an option changes, and runs the search with the options checked at Enter or Search', () => {
        const searches: Array<GraphqlOperation['variables']> = [];
        cy.intercept('POST', '**/modules/graphql', req => {
            const operation = operationOf(req.body, 'SearchNodesQuery');
            if (operation) {
                searches.push(operation.variables);
            }
        });
        const matchCase = () => cy.contains('label', 'Match case').find('input[type=checkbox]');
        search(admin, siteKey, 'Nebula');
        cy.get('table tbody tr').should('have.length', 2);
        cy.contains('tr', 'a nebula of gas').find('input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
        cy.get('[data-snr-role="search-pending"]').should('not.exist');
        matchCase().click();
        matchCase().should('be.checked');
        cy.get('[data-snr-role="search-pending"]').should('be.visible').and('have.text', 'Click Search to apply the changes');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
        matchCase().click();
        cy.get('[data-snr-role="search-pending"]').should('not.exist');
        matchCase().click();
        cy.get('[data-snr-role="search-pending"]').should('be.visible');
        cy.get('input[placeholder="Enter text to search for..."]').type('{enter}');
        cy.get('table tbody tr').should('have.length', 1).and('contain.text', 'Nebula clouds');
        cy.get('[data-snr-role="selected-count"]').should('not.exist');
        cy.get('[data-snr-role="search-pending"]').should('not.exist');
        cy.get('input[placeholder="Enter text to search for..."]').clear().type('ebul{enter}');
        cy.contains('No Matches Found').should('be.visible');
        getComponentByAttr(Dropdown, 'data-snr-role', 'word-match').select('Part of a word (slower)');
        cy.get('[data-snr-role="search-pending"]').should('be.visible');
        cy.contains('No Matches Found').should('be.visible');
        cy.get('[data-snr-role="search"]').click();
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('[data-snr-role="search-pending"]').should('not.exist');
        cy.wrap(searches).should(list => {
            expect(list.map(variables => [variables?.termToSearch, variables?.matchCase, variables?.wordMatch])).to.deep.equal([
                ['Nebula', false, 'WHOLE_WORD'],
                ['Nebula', true, 'WHOLE_WORD'],
                ['ebul', true, 'WHOLE_WORD'],
                ['ebul', true, 'PART_OF_WORD']
            ]);
        });
    });

    it('highlights, previews and replaces with the options of the search shown, not with an option checked since', () => {
        const previews: Array<GraphqlOperation['variables']> = [];
        cy.intercept('POST', '**/modules/graphql', req => {
            const operation = operationOf(req.body, 'PreviewReplaceQuery');
            if (operation) {
                previews.push(operation.variables);
            }
        });
        search(admin, siteKey, 'Nebula');
        cy.get('table tbody tr').should('have.length', 2);
        cy.contains('label', 'Match case').find('input[type=checkbox]').click();
        cy.get('[data-snr-role="search-pending"]').should('be.visible');
        cy.contains('tr', 'a nebula of gas').find('mark').should('have.text', 'nebula');
        cy.contains('tr', 'a nebula of gas').find('input[type=checkbox]').click();
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type('Galaxy');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[data-snr-role="preview-summary"]').should('have.text', '1 occurrence in 1 property in 1 content item');
        cy.wrap(previews).should(list => {
            expect(list, 'preview requests').to.have.length.at.least(1);
            list.forEach(variables => expect(variables?.searchMode).to.eq('CASE_INSENSITIVE'));
        });
        cy.get('[data-snr-role="cancel-replace"]').click();
        cy.get('[role=dialog]').should('not.exist');
        readProperty(`/sites/${siteKey}/contents/snr/option-lower`, 'text', 'en').its('value').should('eq', 'a nebula of gas');
    });

    it('lists whole words by default, marks the hits inside a longer word with Part of a word, and replaces with the value of the search shown', () => {
        const operations: Array<GraphqlOperation['variables'] & {operationName?: string}> = [];
        cy.intercept('POST', '**/modules/graphql', req => {
            ['SearchNodesQuery', 'PreviewReplaceQuery', 'PreviewReplaceSummaryQuery', 'ReplaceInNodesMutation'].forEach(name => {
                const operation = operationOf(req.body, name);
                if (operation) {
                    operations.push({operationName: name, ...operation.variables});
                }
            });
        });
        search(admin, siteKey, 'dwarve');
        cy.get('table tbody tr').should('have.length', 2);
        cy.contains('tr', 'The Dwarves of Erebor').should('not.exist');
        cy.get('[data-snr-role="inside-word"]').should('not.exist');

        getComponentByAttr(Dropdown, 'data-snr-role', 'word-match').select('Part of a word (slower)');
        cy.get('[data-snr-role="search-pending"]').should('be.visible');
        cy.get('[data-snr-role="search"]').click();
        cy.get('table tbody tr').should('have.length', 3);
        cy.contains('tr', 'The Dwarves of Erebor').find('[data-snr-role="inside-word"]').should('be.visible').and('have.text', 'part of a longer word');
        // The helper takes the first line of the Match cell, and the text of the match the second
        cy.contains('tr', 'The Dwarves of Erebor').find('[data-snr-role="inside-word"]').should($helper => {
            const value = $helper[0].nextElementSibling as HTMLElement;
            expect(value.getBoundingClientRect().top, 'the match under the helper').to.be.at.least($helper[0].getBoundingClientRect().bottom - 1);
            expect(value.getBoundingClientRect().left, 'both lines start at the left of the cell').to.be.closeTo($helper[0].getBoundingClientRect().left, 1);
        });
        cy.contains('tr', 'A dwarve among the Dwarves').find('[data-snr-role="inside-word"]').should('be.visible');
        cy.contains('tr', 'a dwarve alone').find('[data-snr-role="inside-word"]').should('not.exist');
        cy.contains('tr', 'The Dwarves of Erebor').should('not.have.attr', 'data-snr-replaceable');
        cy.contains('tr', 'The Dwarves of Erebor').find('input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');

        getComponentByAttr(Dropdown, 'data-snr-role', 'word-match').select('Whole word');
        cy.get('[data-snr-role="search-pending"]').should('be.visible');
        cy.get('table tbody tr').should('have.length', 3);
        cy.get('[data-snr-role="search"]').click();
        cy.get('table tbody tr').should('have.length', 2);
        cy.contains('tr', 'The Dwarves of Erebor').should('not.exist');
        cy.get('[data-snr-role="inside-word"]').should('not.exist');
        cy.contains('tr', 'A dwarve among the Dwarves').find('mark').should('have.length', 1).and('have.text', 'dwarve');
        cy.contains('tr', 'A dwarve among the Dwarves').find('input[type=checkbox]').click();
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type('dwarf');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[data-snr-role="preview-summary"]').should('have.text', '1 occurrence in 1 property in 1 content item');
        cy.contains('[role=dialog] [data-snr-role="preview-item"] button', 'A dwarve among').click();
        cy.get('[role=dialog]').contains('A dwarf among the Dwarves').should('be.visible');
        cy.get('[data-snr-role="run-replace"]').click();
        cy.contains('Replace completed successfully!').should('be.visible');
        readProperty(`/sites/${siteKey}/contents/snr/word-both`, 'text', 'en').its('value').should('eq', 'A dwarf among the Dwarves');
        readProperty(`/sites/${siteKey}/contents/snr/word-plural`, 'text', 'en').its('value').should('eq', 'The Dwarves of Erebor');
        readProperty(`/sites/${siteKey}/contents/snr/word-alone`, 'text', 'en').its('value').should('eq', 'a dwarve alone');
        cy.wrap(operations).should(list => {
            const searches = list.filter(variables => variables.operationName === 'SearchNodesQuery').map(variables => variables.wordMatch);
            expect(searches.slice(0, 3), 'the three searches').to.deep.equal(['WHOLE_WORD', 'PART_OF_WORD', 'WHOLE_WORD']);
            ['PreviewReplaceQuery', 'PreviewReplaceSummaryQuery', 'ReplaceInNodesMutation'].forEach(name => {
                const sent = list.filter(variables => variables.operationName === name);
                expect(sent, name).to.have.length.at.least(1);
                sent.forEach(variables => expect(variables.wordMatch, name).to.eq('WHOLE_WORD'));
            });
        });
    });

    it('finds "lux", "luxe", "luxury" and "deluxe" as whole words by default and inside longer words with Part of a word, and names the value and the term in the heading', () => {
        const rowsOf = (term: string, texts: string[]) => {
            cy.get('input[placeholder="Enter text to search for..."]').clear().type(`${term}{enter}`);
            cy.get('#snr-results-heading').should('contain.text', `"${term}"`);
            cy.get('table tbody tr').should('have.length', texts.length);
            texts.forEach(text => cy.contains('table tbody tr', text).should('exist'));
        };
        search(admin, siteKey, 'lux');
        cy.get('[data-snr-role="word-match"]').should('have.text', 'Whole word');
        cy.get('#snr-results-heading').should('have.text', '2 results with the whole word "lux"');
        cy.get('[data-snr-role="inside-word"]').should('not.exist');
        rowsOf('lux', ['A lux finish', 'A lux lamp, a luxe shade']);
        rowsOf('luxe', ['A luxe villa', 'A lux lamp, a luxe shade']);
        rowsOf('luxury', ['A luxury manor']);
        cy.get('#snr-results-heading').should('have.text', '1 result with the whole word "luxury"');
        rowsOf('deluxe', ['A deluxe room']);
        cy.get('input[placeholder="Enter text to search for..."]').clear().type('lumen{enter}');
        cy.contains('No Matches Found').should('be.visible');
        cy.contains('No text holds the whole word "lumen". Choose Part of a word to find it inside longer words, or adjust your search or filters.')
            .should('be.visible');

        getComponentByAttr(Dropdown, 'data-snr-role', 'word-match').select('Part of a word (slower)');
        cy.get('[data-snr-role="word-match"]').should('have.text', 'Part of a word (slower)');
        rowsOf('lux', ['A lux finish', 'A luxe villa', 'A luxury manor', 'A deluxe room', 'A lux lamp, a luxe shade']);
        cy.get('#snr-results-heading').should('have.text', '5 results containing "lux"');
        ['A luxe villa', 'A luxury manor', 'A deluxe room', 'A lux lamp, a luxe shade'].forEach(text => {
            cy.contains('tr', text).find('[data-snr-role="inside-word"]').should('have.text', 'part of a longer word');
        });
        cy.contains('tr', 'A lux finish').find('[data-snr-role="inside-word"]').should('not.exist');
        rowsOf('luxe', ['A luxe villa', 'A deluxe room', 'A lux lamp, a luxe shade']);
        rowsOf('luxury', ['A luxury manor']);
        cy.get('#snr-results-heading').should('have.text', '1 result containing "luxury"');
        rowsOf('deluxe', ['A deluxe room']);
    });

    it('replaces "lux" as a whole word, then inside longer words, as the search shown lists it', () => {
        const lampPath = `/sites/${siteKey}/contents/snr/lamp`;
        const replaceLamp = (summary: string, newValue: string) => {
            cy.contains('table tbody tr', 'lamp').find('input[type=checkbox]').click();
            cy.get('[data-snr-role="replace"]').click();
            cy.get('input[placeholder="Enter replacement text..."]').type('glow');
            cy.get('[data-snr-role="preview"]').click();
            cy.get('[data-snr-role="preview-summary"]').should('have.text', summary);
            cy.contains('[role=dialog] [data-snr-role="preview-item"] button', 'lamp').click();
            cy.get('[role=dialog]').contains(newValue).should('be.visible');
            cy.get('[data-snr-role="run-replace"]').click();
            cy.contains('Replace completed successfully!').should('be.visible');
            cy.get('[role=dialog]').contains('button', 'Close').click();
            cy.get('[role=dialog]').should('not.exist');
            readProperty(lampPath, 'text', 'en').its('value').should('eq', newValue);
        };
        search(admin, siteKey, 'lux');
        cy.get('table tbody tr').should('have.length', 2);
        replaceLamp('1 occurrence in 1 property in 1 content item', 'A glow lamp, a luxe shade');

        getComponentByAttr(Dropdown, 'data-snr-role', 'word-match').select('Part of a word (slower)');
        cy.get('[data-snr-role="search"]').click();
        cy.get('table tbody tr').should('have.length', 5);
        replaceLamp('1 occurrence in 1 property in 1 content item', 'A glow lamp, a glowe shade');
        readProperty(`/sites/${siteKey}/contents/snr/finish`, 'text', 'en').its('value').should('eq', 'A lux finish');
        readProperty(`/sites/${siteKey}/contents/snr/villa`, 'text', 'en').its('value').should('eq', 'A luxe villa');
    });

    it('says the values of the list, the heading and the empty result in French', () => {
        cy.login(frenchAdmin.username, frenchAdmin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('[data-snr-role="word-match"]').should('have.attr', 'aria-label', 'Trouver le terme en tant que').and('have.text', 'Mot entier');
        cy.get('[data-snr-role="word-match"] [role=listbox]').click();
        cy.get('.moonstone-menuItem').should($items => expect([...$items].map(item => item.textContent)).to.deep.eq(['Mot entier', 'Partie de mot (plus lent)']));
        cy.contains('.moonstone-menuItem', 'Mot entier').click();
        cy.get('input[placeholder="Entrez le texte à rechercher..."]').type('luxury{enter}');
        cy.get('#snr-results-heading').should('have.text', '1 résultat avec le mot entier "luxury"');
        cy.get('input[placeholder="Entrez le texte à rechercher..."]').clear().type('xury{enter}');
        cy.contains('Aucun texte ne contient le mot entier "xury". Choisissez Partie de mot pour le trouver dans des mots plus longs, ou ajustez votre recherche ou vos filtres.')
            .should('be.visible');
        getComponentByAttr(Dropdown, 'data-snr-role', 'word-match').select('Partie de mot (plus lent)');
        cy.get('[data-snr-role="search"]').click();
        cy.get('#snr-results-heading').should('have.text', '1 résultat contenant "xury"');
    });

    it('keeps the case of each hit with Keep original case', () => {
        search(admin, siteKey, 'glider');
        cy.get('table tbody tr').should('have.length', 1).find('input[type=checkbox]').click();
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type('possum');
        getComponentByAttr(Dropdown, 'data-snr-role', 'replacement-case').select('Keep original case');
        cy.get('[role=dialog] [data-snr-role="replacement-case"]').should('have.text', 'Keep original case');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[data-snr-role="preview-summary"]').should('have.text', '3 occurrences in 1 property in 1 content item');
        cy.contains('[role=dialog] [data-snr-role="preview-item"] button', 'Glider').click();
        cy.get('[role=dialog]').contains('Possum, POSSUM and possum').should('be.visible');
        cy.get('[data-snr-role="run-replace"]').click();
        cy.contains('Replace completed successfully!').should('be.visible');
        readProperty(`/sites/${siteKey}/contents/snr/keep-case`, 'text', 'en').its('value').should('eq', 'Possum, POSSUM and possum');
    });

    it('lists a hit with the other apostrophe as a different spelling that cannot be selected, for either apostrophe', () => {
        const reason = 'only inside markup, with other accents or apostrophes, or split by formatting';
        search(admin, siteKey, "Numbat's");
        cy.get('table tbody tr').should('have.length', 2);
        cy.contains('tr', "Numbat's den").should('not.have.attr', 'data-snr-replaceable');
        cy.contains('tr', 'Numbat’s tail').should('have.attr', 'data-snr-replaceable', 'false').and('contain.text', reason);
        cy.get('input[placeholder="Enter text to search for..."]').clear().type('Numbat’s{enter}');
        cy.contains('tr', "Numbat's den").should('have.attr', 'data-snr-replaceable', 'false').and('contain.text', reason);
        cy.contains('tr', 'Numbat’s tail').should('not.have.attr', 'data-snr-replaceable');
        cy.get('table tbody tr').should('have.length', 2);
    });

    it('opens one dialog close to the size of the screen, and folds each result of the preview until a click', () => {
        cy.viewport(1440, 900);
        search(admin, siteKey, 'wombat');
        cy.get('table tbody tr').should('have.length', 2);
        cy.contains('tr', 'Aardvark wombat').find('input[type=checkbox]').click();
        cy.contains('tr', 'Zebra wombat').find('input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '2 selected');
        cy.get('[data-snr-role="replace"]').click();
        cy.get('[role=dialog]').should($dialog => {
            const dialog = $dialog[0].getBoundingClientRect();
            const atLeftEdge = $dialog[0].ownerDocument.elementFromPoint(dialog.left + 8, dialog.top + 40);
            expect(dialog.width, 'width').to.be.closeTo(1440 - 32, 1);
            expect(dialog.height, 'height').to.be.closeTo(900 - 32, 1);
            expect($dialog[0].contains(atLeftEdge), 'the left edge of the dialog is in view').to.equal(true);
        });
        cy.get('input[placeholder="Enter replacement text..."]').type('numbat');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[role=dialog] [data-snr-role="preview-item"] button[aria-expanded]').should('have.length', 2).then($headers => {
            expect([...$headers].map(header => header.textContent)).to.have.members([
                'Aardvark wombat Simple text 1 occurrence in 1 property',
                'Zebra wombat Simple text 1 occurrence in 1 property'
            ]);
            expect([...$headers].map(header => header.getAttribute('aria-expanded'))).to.deep.equal(['false', 'false']);
        });
        cy.get('[role=dialog]').contains('Aardvark numbat').should('not.be.visible');
        cy.get('[role=dialog]').contains('Zebra numbat').should('not.be.visible');
        cy.contains('[role=dialog] [data-snr-role="preview-item"] button', 'Aardvark wombat').click();
        cy.contains('[role=dialog] [data-snr-role="preview-item"] button', 'Aardvark wombat').should('have.attr', 'aria-expanded', 'true');
        cy.get('[role=dialog]').contains('Aardvark numbat').should('be.visible');
        cy.contains('[role=dialog] [data-snr-role="preview-item"]', 'Aardvark wombat').find('[data-snr-role="preview-property"]').should($property => {
            const [label, values] = [...$property[0].children] as HTMLElement[];
            const [current, next] = [...values.children] as HTMLElement[];
            const summary = ($property[0].closest('[data-snr-role="preview-item"]') as HTMLElement).querySelector('button .moonstone-typography:last-child') as HTMLElement;
            expect(label.textContent, 'property').to.eq('Text (text)');
            expect(parseFloat(getComputedStyle(label).fontSize), 'property size').to.be.greaterThan(parseFloat(getComputedStyle(summary).fontSize));
            expect(values.children, 'values only').to.have.length(2);
            expect(current.textContent, 'current value').to.eq('Aardvark wombat');
            expect(next.textContent, 'new value').to.eq('Aardvark numbat');
            expect(current.getBoundingClientRect().right, 'side by side').to.be.at.most(next.getBoundingClientRect().left);
        });
        cy.get('[role=dialog]').contains('Before').should('not.exist');
        cy.get('[role=dialog]').contains('After').should('not.exist');
        cy.get('[role=dialog]').contains('Zebra numbat').should('not.be.visible');
        cy.contains('[role=dialog] [data-snr-role="preview-item"] button', 'Aardvark wombat').click();
        cy.get('[role=dialog]').contains('Aardvark numbat').should('not.be.visible');
        cy.contains('button', 'Cancel').click();
        cy.get('[role=dialog]').should('not.exist');
        readProperty(`/sites/${siteKey}/contents/snr/sort-aardvark`, 'text', 'en').its('value').should('eq', 'Aardvark wombat');
    });

    it('holds the terms above the preview, previews on Enter, and replaces only the term of the preview shown, in the same dialog', () => {
        cy.viewport(1440, 900);
        cy.intercept('POST', '**/modules/graphql', req => {
            if (operationOf(req.body, 'ReplaceInNodesMutation')) {
                req.alias = 'replace';
            }
        });
        search(admin, siteKey, 'dingo');
        cy.get('table tbody tr').should('have.length', 1).find('input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
        cy.get('[data-snr-role="replace"]').click();
        cy.get('[role=dialog] [data-snr-role="replace-terms"]').as('terms').find('h3').should('have.text', 'Replace in 1 property');
        // The title of each section is Moonstone's bold subheading, smaller than the title of the dialog
        cy.get('[role=dialog] section h3').should('have.length', 2).each($title => {
            expect(getComputedStyle($title[0]).fontSize, 'section title size').to.eq('16px');
            expect(getComputedStyle($title[0]).fontWeight, 'section title weight').to.eq('700');
        });
        cy.get('@terms').find('#snr-search-term').should('have.value', 'dingo').and('have.attr', 'readonly');
        cy.get('[role=dialog]').should($dialog => {
            const terms = $dialog.find('[data-snr-role="replace-terms"]')[0].getBoundingClientRect();
            const preview = $dialog.find('[data-snr-role="replace-preview"]')[0].getBoundingClientRect();
            const field = $dialog.find('#snr-replacement-term')[0].getBoundingClientRect();
            const button = $dialog.find('[data-snr-role="preview"]')[0].getBoundingClientRect();
            const searchField = $dialog.find('#snr-search-term')[0].getBoundingClientRect();
            expect(terms.bottom, 'terms above the preview').to.be.at.most(preview.top);
            expect(button.left, 'Preview right of the field').to.be.at.least(field.right);
            expect(button.left - field.right, 'Preview right after the field').to.be.at.most(24);
            expect(button.top, 'Preview on the line of the field').to.be.lessThan(field.bottom);
            expect(field.width, 'replacement field width').to.be.within(300, 360);
            expect(searchField.width, 'search field width').to.be.closeTo(field.width, 1);
        });
        cy.get('[data-snr-role="replace-preview"]').should('contain.text', 'Click Preview, or press Enter in the replacement field');
        cy.get('[data-snr-role="preview-item"]').should('not.exist');
        cy.get('[data-snr-role="preview"], [data-snr-role="cancel-replace"], [data-snr-role="run-replace"]')
            .should('have.length', 3)
            .each($button => expect($button, $button.text()).to.have.attr('data-size', 'big'));
        cy.get('[data-snr-role="preview"]').should('have.attr', 'data-color', 'accent').and('have.attr', 'data-variant', 'default');
        cy.get('[data-snr-role="run-replace"]').should('be.disabled').and('have.text', 'Replace').and('have.attr', 'data-color', 'accent')
            .and('have.attr', 'data-variant', 'default');
        cy.get('#snr-replacement-term').should('be.focused').type('dhole{enter}');
        cy.get('[role=dialog] [data-snr-role="preview-item"]').should('have.length', 1);
        cy.get('[data-snr-role="run-replace"]').should('be.enabled');
        cy.get('#snr-replacement-term').clear().type('Thylacine');
        cy.get('[data-snr-role="preview-outdated"]').should('be.visible').and('contain.text', 'The replacement term changed');
        cy.get('[data-snr-role="run-replace"]').should('be.disabled');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[data-snr-role="preview-outdated"]').should('not.exist');
        cy.contains('[role=dialog] [data-snr-role="preview-item"] button', 'Dingo howls at night').click();
        cy.get('[role=dialog]').contains('Thylacine howls at night').should('be.visible');
        cy.get('[data-snr-role="run-replace"]').should('be.enabled').click();
        cy.wait('@replace').its('request.body').then(body => {
            expect(operationOf(body, 'ReplaceInNodesMutation')?.variables?.replacementTerm, 'the term of the preview shown').to.eq('Thylacine');
        });
        cy.get('[role=dialog]').contains('Replace completed successfully!').should('be.visible');
        cy.get('[role=dialog]').invoke('outerWidth').should('be.closeTo', 1440 - 32, 1);
        readProperty(`/sites/${siteKey}/contents/snr/howl`, 'text', 'en').its('value').should('eq', 'Thylacine howls at night');
        cy.get('[role=dialog]').contains('button', 'Close').click();
        cy.get('[role=dialog]').should('not.exist');
    });

    it('keeps both term fields inside the terms card on a narrow screen', () => {
        search(admin, siteKey, 'wombat');
        cy.contains('tr', 'Aardvark wombat').find('input[type=checkbox]').click();
        cy.get('[data-snr-role="replace"]').click();
        cy.get('[role=dialog] [data-snr-role="replace-terms"]').should('be.visible');
        cy.viewport(400, 800);
        cy.get('[role=dialog] [data-snr-role="replace-terms"]').should($card => {
            const card = $card[0].getBoundingClientRect();
            ['#snr-search-term', '#snr-replacement-term'].forEach(field => {
                const box = $card.find(field)[0].getBoundingClientRect();
                expect(box.left, `${field} inside the card`).to.be.at.least(card.left);
                expect(box.right, `${field} inside the card`).to.be.at.most(card.right);
            });
        });
        cy.get('[data-snr-role="cancel-replace"]').click();
        cy.get('[role=dialog]').should('not.exist');
    });

    it('warns before Replace that an item could not be previewed, then says which item failed and changes the other', () => {
        search(admin, siteKey, 'gecko');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('table thead input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '2 selected');
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type('Skink');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[role=dialog] [data-snr-role="preview-item"]').should('have.length', 2);
        uuidOf(lizardPath('2')).then(uuid => {
            gqlOk(asRoot(), 'mutation Delete($path: String!) { jcr { deleteNode(pathOrId: $path) } }', {path: lizardPath('2')});
            cy.get('[data-snr-role="preview-summary-failed"]').should('not.exist');
            cy.get('[data-snr-role="preview"]').click();
            cy.get('[data-snr-role="preview-summary-failed"]')
                .should('have.text', '1 selected content item could not be previewed: the replacement may fail on it');
            cy.get('[data-snr-role="run-replace"]').should('be.enabled').click();
            cy.get('[role=dialog]').contains('Replace completed with some errors').should('be.visible');
            cy.get('[role=dialog] .moonstone-chip').should($chips => {
                const labels = [...$chips].map(chip => chip.textContent);
                expect(labels).to.include('1 Successful');
                expect(labels).to.include('1 Failed');
            });
            cy.get('[role=dialog]').contains(`${uuid}: This item no longer exists, or you may no longer read it: search again.`).should('be.visible');
        });
        readProperty(lizardPath('1'), 'text', 'en').its('value').should('eq', 'Skink one');
        cy.get('[role=dialog]').contains('button', 'Close').click();
        cy.get('[role=dialog]').should('not.exist');
    });

    it('keeps a long name on the line of its chevron in the preview, cut with an ellipsis', () => {
        cy.viewport(1440, 900);
        search(admin, siteKey, 'bilby');
        cy.get('table tbody tr').should('have.length', 1).find('input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type('bandicoot');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[role=dialog] [data-snr-role="preview-item"] button[aria-expanded]').should($header => {
            const header = $header[0];
            const label = header.querySelector('.moonstone-typography') as HTMLElement;
            const chevron = header.querySelector('svg') as SVGElement;
            expect(label.getBoundingClientRect().top, 'label beside the chevron').to.be.lessThan(chevron.getBoundingClientRect().bottom);
            expect(label.scrollWidth, 'label cut').to.be.greaterThan(label.clientWidth);
            expect(header.getBoundingClientRect().right, 'inside the dialog').to.be.at.most(1440 - 32);
        });
    });

    it('shows the type of each item next to its name, and its path at the top right, cut on the left', () => {
        cy.viewport(1440, 900);
        search(admin, siteKey, 'platypus');
        cy.get('table tbody tr').should('have.length', 1).find('input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type('Echidna');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[role=dialog] [data-snr-role="preview-item"]').should('have.length', 1).as('item');
        cy.get('@item').find('[data-snr-role="preview-item-type"]').should('have.text', 'Simple text').and('have.attr', 'title', 'jnt:text');
        cy.get('@item').find('[data-snr-role="preview-item-path"]')
            .should('have.text', '…/a-second-folder-with-a-long-name-inside/monotreme')
            .and('have.attr', 'title', deepPath);
        cy.get('@item').should($item => {
            const card = $item[0].getBoundingClientRect();
            const name = ($item[0].querySelector('button .moonstone-typography') as HTMLElement).getBoundingClientRect();
            const type = ($item[0].querySelector('[data-snr-role="preview-item-type"]') as HTMLElement).getBoundingClientRect();
            const path = ($item[0].querySelector('[data-snr-role="preview-item-path"]') as HTMLElement).getBoundingClientRect();
            expect(type.left, 'badge right after the name').to.be.within(name.right, name.right + 16);
            expect(type.top, 'badge on the line of the name').to.be.lessThan(name.bottom);
            expect(path.top, 'path on the line of the name').to.be.lessThan(name.bottom);
            expect(card.right - path.right, 'path at the right of the card').to.be.lessThan(16);
        });
        cy.get('[role=dialog]').contains('Echidna eggs').should('not.be.visible');
        cy.get('@item').find('button[aria-expanded]').should('have.attr', 'aria-expanded', 'false').click();
        cy.get('@item').find('button[aria-expanded]').should('have.attr', 'aria-expanded', 'true');
        cy.get('[role=dialog]').contains('Echidna eggs').should('be.visible');
        cy.contains('button', 'Cancel').click();
        cy.get('[role=dialog]').should('not.exist');
        readProperty(deepPath, 'text', 'en').its('value').should('eq', 'Platypus eggs');
    });

    it('counts the occurrences per item and for the whole selection with one preview request, in the text of rich text only, and writes nothing on Cancel', () => {
        let previewRequests = 0;
        cy.intercept('POST', '**/modules/graphql', req => {
            if (operationOf(req.body, 'PreviewReplaceQuery')) {
                previewRequests += 1;
            }
        });
        cy.viewport(1440, 900);
        search(admin, siteKey, 'bettong');
        cy.get('table tbody tr').should('have.length', 3);
        cy.get('table thead input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '3 selected');
        cy.get('[data-snr-role="replace"]').should('have.text', 'Replace with…').click();
        cy.get('[data-snr-role="replace-preview"]').should('be.visible');
        cy.get('[data-snr-role="preview-summary"]').should('not.exist');
        cy.get('input[placeholder="Enter replacement text..."]').type('Potoroo');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[data-snr-role="replace-preview"]').should($preview => {
            const summary = $preview.find('h3').next();
            expect(summary, 'the summary right under the heading').to.have.attr('data-snr-role', 'preview-summary');
            expect(summary).to.have.text('5 occurrences in 3 properties in 2 content items');
            expect($preview.find('[data-snr-role="preview-item"]'), 'the items beside the summary').to.have.length(2);
            expect(previewRequests, 'preview requests').to.eq(1);
        });
        cy.contains('[role=dialog] [data-snr-role="preview-item"]', marsupialPath)
            .find('button[aria-expanded] > :last-child').should('have.text', '3 occurrences in 2 properties');
        cy.contains('[role=dialog] [data-snr-role="preview-item"]', richPath)
            .find('button[aria-expanded] > :last-child').should('have.text', '2 occurrences in 1 property');
        cy.get('[data-snr-role="cancel-replace"]').click();
        cy.get('[role=dialog]').should('not.exist');
        readProperty(marsupialPath, 'jcr:description', 'en').its('value').should('eq', 'The bettong digs; a Bettong eats truffles');
        readProperty(richPath, 'text', 'en').its('value').should('eq', RICH_BETTONG);
    });

    it('says why the summary of the whole selection failed, and keeps Replace disabled', () => {
        // The answer the server gives a selection of more than 2000 properties
        answerWithError('PreviewReplaceSummaryQuery', 'At most 2000 properties per call');
        search(admin, siteKey, 'wombat');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('table thead input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '2 selected');
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type('numbat');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[role=dialog] [data-snr-role="preview-item"]').should('have.length', 2);
        cy.get('[data-snr-role="preview-summary-error"]')
            .should('have.text', 'The whole selection could not be previewed, so Replace stays disabled: At most 2000 properties per call');
        cy.get('[data-snr-role="preview-summary"]').should('not.exist');
        cy.get('[data-snr-role="run-replace"]').should('be.disabled');
        cy.get('[data-snr-role="cancel-replace"]').click();
        cy.get('[role=dialog]').should('not.exist');
    });

    it('previews one page of items at a time, each with all its properties, and replaces the items of every page', () => {
        // A page of the preview leaves the search in Apollo's cache: the search is never sent again
        let previewed = false;
        let searchesAfterPreview = 0;
        cy.intercept('POST', '**/modules/graphql', req => {
            if (previewedItems(req.body).length > 0) {
                req.alias = 'preview';
                previewed = true;
            }
            if (previewed && operationOf(req.body, 'SearchNodesQuery')) {
                searchesAfterPreview += 1;
            }
        });
        const rows = 2 * PAGER_ITEMS.length;
        search(admin, siteKey, 'kiwi');
        cy.get('table tbody tr').should('have.length', rows);
        cy.get('table thead input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', `${rows} selected`);
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type('Takahe');
        cy.get('[data-snr-role="preview"]').click();
        cy.wait('@preview').its('request.body').then(body => {
            expect(previewedItems(body), 'items').to.have.length(20);
            expect(previewedProperties(body), 'properties').to.have.length(40);
        });
        cy.get('[role=dialog] [data-snr-role="preview-item"]').should('have.length', 20);
        cy.get('[data-snr-role="preview-summary"]').should('have.text', `${rows} occurrences in ${rows} properties in ${PAGER_ITEMS.length} content items`);
        cy.get('[data-snr-role="replace-preview"]').should('not.contain.text', 'on every page');
        // The pagination sits in the footer, left of Cancel and Replace, so the list keeps the height of its card
        cy.get('[role=dialog] .moonstone-modalFooter').contains(`1-20 of ${PAGER_ITEMS.length}`).should('be.visible');
        cy.get('[role=dialog] .moonstone-modalFooter [data-testid="pagination-button-next-page"]').click();
        cy.wait('@preview').its('request.body').then(body => {
            expect(previewedItems(body), 'items').to.have.length(5);
            expect(previewedProperties(body), 'properties').to.have.length(10);
        });
        cy.get('[role=dialog] [data-snr-role="preview-item"]').should('have.length', 5);
        cy.get('[role=dialog]').contains(`21-25 of ${PAGER_ITEMS.length}`).should('be.visible');
        cy.get('[data-snr-role="preview-summary"]').should('have.text', `${rows} occurrences in ${rows} properties in ${PAGER_ITEMS.length} content items`)
            .then(() => expect(searchesAfterPreview, 'searches sent again after a page of the preview').to.eq(0));
        cy.get('[data-snr-role="run-replace"]').click();
        cy.contains('Replace completed successfully!').should('be.visible');
        PAGER_ITEMS.forEach(number => {
            readProperty(`/sites/${siteKey}/contents/pager/bird-${number}`, 'jcr:title', 'en').its('value').should('eq', `Takahe bird ${number}`);
            readProperty(`/sites/${siteKey}/contents/pager/bird-${number}`, 'body', 'en').its('value').should('eq', `<p>Takahe nest ${number}</p>`);
        });
    });

    it('shows in the Modified column the last modification of the item, in the time zone of the browser', () => {
        const zebraPath = `/sites/${siteKey}/contents/snr/sort-zebra`;
        const pad = (value: number) => String(value).padStart(2, '0');
        const local = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
        // A tag belongs to the item, not to its English text
        gqlOk(asRoot(), `mutation Tag($path: String!) { jcr { mutateNode(pathOrId: $path) {
            addMixins(mixins: ["jmix:tagged"]) mutateProperty(name: "j:tagList") { setValues(values: ["snr-tag"]) } } } }`, {path: zebraPath});
        readProperty(zebraPath, 'jcr:lastModified').its('value').then((modified: string) => {
            search(admin, siteKey, 'zebra');
            showColumns('Modified');
            cy.contains('table thead th', 'Modified').invoke('index').then(column => {
                cy.contains('table tbody tr', 'Zebra wombat').find('td').eq(column).should('have.text', local(new Date(modified)));
            });
        });
    });

    it('uses the full width of the panel', () => {
        cy.viewport(1900, 1000);
        search(admin, siteKey, 'globex');
        cy.get('table tbody tr').should('have.length.greaterThan', 0);
        cy.get('.moonstone-layoutContent').should($area => {
            const area = $area[0].getBoundingClientRect();
            const cards = Array.from($area[0].querySelectorAll('*'))
                .filter(el => getComputedStyle(el).boxShadow !== 'none' && el.getBoundingClientRect().width > 200)
                .map(el => el.getBoundingClientRect());
            expect(cards.length, 'cards rendered').to.be.greaterThan(1);
            const left = Math.min(...cards.map(r => r.left)) - area.left;
            const right = area.right - Math.max(...cards.map(r => r.right));
            // same margin on both sides; the right one may add a scrollbar
            expect(right - left, 'right margin minus left margin').to.be.within(0, 20);
        });
    });

    it('sorts the results by name, then by date of change, and shows the Moonstone pagination under the table, 100 of 25, 50, 100 or 200 rows per page', () => {
        const aardvarkPath = `/sites/${siteKey}/contents/snr/sort-aardvark`;
        ['Aardvark wombat, changed', 'Aardvark wombat'].forEach(value => {
            gqlOk(asRoot(), `mutation Touch($path: String!, $value: String!) { jcr { mutateNode(pathOrId: $path) {
                mutateProperty(name: "text") { setValue(language: "en", value: $value) } } } }`, {path: aardvarkPath, value});
        });
        readProperty(`/sites/${siteKey}/contents/snr/sort-zebra/j:translation_en`, 'jcr:lastModified').its('value').then(zebraModified => {
            readProperty(`${aardvarkPath}/j:translation_en`, 'jcr:lastModified').its('value')
                .should(aardvarkModified => expect(Date.parse(aardvarkModified) - Date.parse(zebraModified), 'Aardvark changed a second or more later').to.be.at.least(1000));
        });
        search(admin, siteKey, 'wombat');
        cy.get('table tbody tr').should('have.length', 2);
        cy.contains('table thead th', 'Name').should('have.attr', 'aria-sort', 'ascending');
        cy.get('table tbody tr').first().should('contain.text', 'Aardvark wombat');
        cy.contains('table thead th', 'Name').click();
        cy.contains('table thead th', 'Name').should('have.attr', 'aria-sort', 'descending');
        cy.get('table tbody tr').first().should('contain.text', 'Zebra wombat');
        showColumns('Modified');
        cy.contains('table thead th', 'Modified').click();
        cy.contains('table thead th', 'Modified').should('have.attr', 'aria-sort', 'ascending');
        cy.contains('table thead th', 'Name').should('not.have.attr', 'aria-sort');
        cy.get('table tbody tr').first().should('contain.text', 'Zebra wombat');
        cy.contains('table thead th', 'Modified').click();
        cy.contains('table thead th', 'Modified').should('have.attr', 'aria-sort', 'descending');
        cy.get('table tbody tr').first().should('contain.text', 'Aardvark wombat');
        pagination().should('contain.text', '1-2 of 2').and('contain.text', 'Rows per page');
        pagination().find('[data-testid="pagination-dropdown-items-per-page"] [role=listbox]').should('have.attr', 'aria-label', '100').click();
        cy.get('.moonstone-menuItem').should($items => expect([...$items].map(item => item.textContent)).to.deep.eq(['25', '50', '100', '200']));
        cy.contains('.moonstone-menuItem', /^100$/).click();
        cy.get('.moonstone-menuItem').should('not.exist');
        // No module CSS changes the rows: Moonstone draws them 48 px high
        cy.get('table tbody tr').first().invoke('outerHeight').should('eq', 48);
    });

    it('filters the results with the filter bar of the search card: a path set before the search, then a content type', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible');
        cy.get('section[aria-labelledby="snr-search-heading"] [data-snr-role="filter-bar"]').should('be.visible').then($bar => {
            const bar = $bar[0].getBoundingClientRect();
            cy.get('[data-snr-role="word-match"]').should($option => {
                expect(bar.top, 'below the options').to.be.at.least($option[0].getBoundingClientRect().bottom);
            });
        });
        cy.contains('button', /^Filters/).should('not.exist');
        cy.get('[data-snr-role="filter-bar"] [data-filter]').should('have.length', 5).then($chips => {
            expect([...$chips].map(chip => chip.dataset.filter)).to.deep.equal(['contentType', 'path', 'publicationStatus', 'lockStatus', 'workInProgress']);
        });
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').should('have.class', 'moonstone-empty').and('have.text', 'Content type');
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').should('have.class', 'moonstone-empty').and('have.text', 'Path');
        cy.get('[data-snr-role="filter-bar"] [data-filter="publicationStatus"]').should('have.class', 'moonstone-empty').and('have.text', 'Publication status');
        cy.get('[data-snr-role="filter-bar"] [data-filter="lockStatus"]').should('have.class', 'moonstone-empty').and('have.text', 'Lock');
        cy.get('[data-snr-role="filter-bar"] [data-filter="workInProgress"]').should('have.class', 'moonstone-empty').and('have.text', 'Work in progress');
        cy.get('[data-snr-role="filter-bar"]').contains('button', 'Add filter').click();
        cy.get('.moonstone-collectionBar_addFilterMenu [data-filter]').then($items => {
            expect([...$items].map(item => item.dataset.filter)).to.deep.equal(['created', 'modified']);
        });
        cy.get('.moonstone-menu_overlay').click();
        cy.get('.moonstone-collectionBar_addFilterMenu').should('not.exist');
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').contains('button', 'Path').click();
        cy.get('[role=dialog][data-filter="path"] input').type(`/sites/${siteKey}/contents/snr/sort-zebra{enter}`);
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').should('contain.text', `/sites/${siteKey}/contents/snr/sort-zebra`);
        cy.get('table').should('not.exist');
        cy.get('[data-snr-role="search-pending"]').should('not.exist');
        cy.get('input[placeholder="Enter text to search for..."]').type('wombat{enter}');
        cy.get('table tbody tr').should('have.length', 1).and('contain.text', 'Zebra wombat');
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"] button[aria-label="Clear the Path filter"]').click();
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').should('have.class', 'moonstone-empty');
        cy.get('table tbody tr').should('have.length', 1);
        cy.get('[data-snr-role="search"]').click();
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').contains('button', 'Content type').click();
        cy.get('[role=dialog][data-filter="contentType"]').within(() => {
            cy.get('input[value="jnt:bigText"]').check();
            cy.contains('button', 'Close').click();
        });
        cy.get('[data-snr-role="search"]').click();
        cy.contains('No Matches Found').should('be.visible');
        cy.get('[data-snr-role="clear-filters"]').click();
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').should('have.class', 'moonstone-empty');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('[data-snr-role="search-pending"]').should('not.exist');
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').contains('button', 'Content type').click();
        cy.get('[role=dialog][data-filter="contentType"]').within(() => {
            cy.get('input[value="jnt:bigText"]').check();
            cy.get('input[value="jnt:text"]').check();
            cy.contains('button', 'Close').click();
        });
        cy.get('[data-snr-role="search"]').click();
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('[data-snr-role="filter-bar"]').contains('button', 'Clear all').click();
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').should('have.class', 'moonstone-empty');
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').should('have.class', 'moonstone-empty');
        cy.get('[data-snr-role="filter-bar"]').contains('button', 'Clear all').should('not.exist');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('[data-snr-role="search-pending"]').should('have.text', 'Click Search to apply the changes');
    });

    it('keeps the results and the selection when a filter changes, and applies the filters at the next search, which starts with no row selected', () => {
        search(admin, siteKey, 'wombat');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('[data-snr-role="search-pending"]').should('not.exist');
        cy.contains('tr', 'Aardvark wombat').find('input[type=checkbox]').click();
        cy.get('table tbody input[type=checkbox]:checked').should('have.length', 1);
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').contains('button', 'Path').click();
        cy.get('[role=dialog][data-filter="path"] input').type(`/sites/${siteKey}/contents/snr/sort-zebra`);
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').should('contain.text', `/sites/${siteKey}/contents/snr/sort-zebra`);
        cy.get('[role=dialog][data-filter="path"]').within(() => {
            cy.contains('button', 'Apply').should('not.exist');
            cy.contains('button', 'Close').click();
        });
        cy.get('[role=dialog][data-filter="path"]').should('not.exist');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('table tbody input[type=checkbox]:checked').should('have.length', 1);
        cy.get('[data-snr-role="search-pending"]').should('be.visible').and('have.text', 'Click Search to apply the changes');
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"] button[aria-label="Clear the Path filter"]').click();
        cy.get('[data-snr-role="search-pending"]').should('not.exist');
        cy.get('table tbody input[type=checkbox]:checked').should('have.length', 1);
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').contains('button', 'Path').click();
        cy.get('[role=dialog][data-filter="path"] input').type(`/sites/${siteKey}/contents/snr/sort-zebra{enter}`);
        cy.get('[role=dialog][data-filter="path"]').should('not.exist');
        cy.get('[data-snr-role="search-pending"]').should('be.visible');
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
        cy.get('[data-snr-role="search"]').click();
        cy.get('table tbody tr').should('have.length', 1).and('contain.text', 'Zebra wombat');
        cy.get('table tbody input[type=checkbox]:checked').should('not.exist');
        cy.get('[data-snr-role="selected-count"]').should('not.exist');
        cy.get('[data-snr-role="search-pending"]').should('not.exist');
    });

    it('sets the path filter to the item picked in the jContent picker', () => {
        const picked = `/sites/${siteKey}/contents/snr/sort-zebra`;
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible');
        cy.window().its('CE_API.openPicker').should('be.a', 'function');
        cy.window().then(win => {
            const contentEditor = (win as unknown as {CE_API: {openPicker: (options: {setValue: (nodes: Array<{path: string}>) => void}) => void}}).CE_API;
            cy.stub(contentEditor, 'openPicker').as('openPicker').callsFake(({setValue}) => setValue([{path: picked}]));
        });
        // The bar reads the picker when it renders: the typed term renders it again
        cy.get('input[placeholder="Enter text to search for..."]').type('wombat');
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').contains('button', 'Path').click();
        cy.get('[role=dialog][data-filter="path"]').contains('button', 'Pick a page or a content item').click();
        cy.get('@openPicker').should('have.been.calledOnceWith', Cypress.sinon.match({type: 'editorial', site: siteKey, lang: 'en'}));
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').should('contain.text', picked);
        cy.get('[data-snr-role="search"]').click();
        cy.get('table tbody tr').should('have.length', 1).and('contain.text', 'Zebra wombat');
    });

    it('filters the results by the date of change picked in the calendar of the filter bar', () => {
        const pickFirstDayOfLastMonth = (field: string) => {
            cy.get(`[role=dialog][data-filter="modified"] input[aria-label="${field}"]`).click();
            cy.get('[data-testid="calendar"]').find('button[aria-label="Previous month"]').click();
            cy.get('[data-testid="calendar"]').contains('button', /^1$/).click();
            cy.get('[data-testid="calendar"]').should('not.exist');
        };
        const addModifiedFilter = () => {
            cy.get('[data-snr-role="filter-bar"]').contains('button', 'Add filter').click();
            cy.get('.moonstone-collectionBar_addFilterMenu [data-filter="modified"]').click();
            cy.get('[role=dialog][data-filter="modified"]').should('be.visible');
        };
        const closeSelector = () => {
            cy.get('[role=dialog][data-filter="modified"]').contains('button', 'Close').click();
            cy.get('[role=dialog][data-filter="modified"]').should('not.exist');
        };
        search(admin, siteKey, 'wombat');
        cy.get('table tbody tr').should('have.length', 2);
        addModifiedFilter();
        pickFirstDayOfLastMonth('To');
        closeSelector();
        cy.get('[data-snr-role="filter-bar"] [data-filter="modified"]').should('contain.text', 'until');
        cy.get('[data-snr-role="search"]').click();
        cy.contains('No Matches Found').should('be.visible');
        cy.get('[data-snr-role="clear-filters"]').click();
        cy.get('table tbody tr').should('have.length', 2);
        addModifiedFilter();
        pickFirstDayOfLastMonth('From');
        closeSelector();
        cy.get('[data-snr-role="filter-bar"] [data-filter="modified"]').should('contain.text', 'since');
        cy.get('[data-snr-role="search"]').click();
        cy.get('table tbody tr').should('have.length', 2);
    });

    it('runs the search with one click on Search while a filter selector is open', () => {
        search(admin, siteKey, 'quokka');
        cy.get('table tbody tr').should('have.length', 4);
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').contains('button', 'Content type').click();
        cy.get('[role=dialog][data-filter="contentType"] input[value="jnt:bigText"]').check();
        cy.get('[data-snr-role="search-pending"]').should('be.visible');
        cy.get('[role=dialog][data-filter="contentType"]').should('be.visible');
        cy.get('[data-snr-role="search"]').should($search => {
            const box = $search[0].getBoundingClientRect();
            const top = $search[0].ownerDocument.elementFromPoint(box.left + (box.width / 2), box.top + (box.height / 2));
            expect(top?.classList.contains('moonstone-collectionBar_overlay'), 'the overlay of the selector over Search').to.equal(true);
        });
        cy.get('[data-snr-role="search"]').then(clickWithPointer);
        cy.get('[role=dialog][data-filter="contentType"]').should('not.exist');
        cy.get('table tbody tr').should('have.length', 1).and('not.contain.text', 'Quokka page');
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').should('not.have.class', 'moonstone-empty');
        cy.get('[data-snr-role="search-pending"]').should('not.exist');
    });

    it('says to click Search to apply the changes only while Search can run', () => {
        search(admin, siteKey, 'wombat');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').contains('button', 'Path').click();
        cy.get('[role=dialog][data-filter="path"] input').type(`/sites/${siteKey}/contents/snr/sort-zebra{enter}`);
        cy.get('[role=dialog][data-filter="path"]').should('not.exist');
        cy.get('[data-snr-role="search-pending"]').should('be.visible');
        cy.get('input[placeholder="Enter text to search for..."]').clear();
        cy.get('[data-snr-role="search"]').should('be.disabled');
        cy.get('[data-snr-role="search-pending"]').should('not.exist');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('input[placeholder="Enter text to search for..."]').type('wombat');
        cy.get('[data-snr-role="search"]').should('be.enabled');
        cy.get('[data-snr-role="search-pending"]').should('be.visible');
    });

    it('shows the Replace with button above the results table, at its right edge: greyed out until a row is selected, the count in the chip', () => {
        search(admin, siteKey, 'wombat');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('[data-snr-role="replace"]').should('be.visible').and('be.disabled').and('have.text', 'Replace with…');
        cy.get('[data-snr-role="selected-count"]').should('not.exist');
        cy.contains('tr', 'Aardvark wombat').find('input[type=checkbox]').click();
        cy.get('[data-snr-role="replace"]').should('be.enabled').and('have.text', 'Replace with…');
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
        cy.contains('tr', 'Zebra wombat').find('input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '2 selected');
        cy.get('[data-snr-role="replace"]').should('be.enabled').and('have.text', 'Replace with…').then($button => {
            const button = $button[0].getBoundingClientRect();
            // The box shows the table, which may be wider and scroll in it
            resultsBox().should($box => {
                const table = $box[0].getBoundingClientRect();
                expect(button.bottom, 'above the table').to.be.at.most(table.top);
                expect(Math.abs(table.right - button.right), 'at the right edge of the table').to.be.lessThan(2);
            });
        });
        cy.get('[data-snr-role="replace"]').then(clickWithPointer);
        cy.get('[role=dialog] [data-snr-role="replace-terms"] h3').should('have.text', 'Replace in 2 properties');
        cy.get('[data-snr-role="run-replace"]').should('have.text', 'Replace');
        cy.get('[data-snr-role="cancel-replace"]').click();
        cy.get('[role=dialog]').should('not.exist');
        cy.get('.moonstone-header').contains('button', /Replace/).should('not.exist');
        cy.contains('tr', 'Aardvark wombat').find('input[type=checkbox]').click();
        cy.contains('tr', 'Zebra wombat').find('input[type=checkbox]').click();
        cy.get('[data-snr-role="replace"]').should('be.disabled').and('have.text', 'Replace with…');
        cy.get('[data-snr-role="selected-count"]').should('not.exist');
        cy.get('[data-snr-role="replace"]').then(clickWithPointer);
        cy.get('input[placeholder="Enter replacement text..."]').should('not.exist');
        movePointerAway();
    });

    it('ends each row with a menu of three actions: edit, open the parent in jContent, open in the side panel', () => {
        // The edit action of jContent for a page is another one, with the same label
        const openMenu = (rowText: string, editAction = 'searchAndReplaceEdit') => {
            cy.contains('tr', rowText).find('[data-snr-role="row-actions"]').click();
            cy.get('#menuHolder .moonstone-menuItem').should($items => {
                expect([...$items].map(item => item.dataset.selRole)).to.deep.equal([editAction, 'searchAndReplaceOpenParent', 'searchAndReplaceOpenInSidePanel']);
            });
        };

        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`, {
            onBeforeLoad: win => cy.stub(win, 'open').as('windowOpen')
        });
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('wombat{enter}');
        cy.get('table tbody tr').should('have.length', 2);
        cy.contains('tr', 'Aardvark wombat').should('contain.text', `/sites/${siteKey}/contents/snr/sort-aardvark`).find('a').should('not.exist');

        openMenu('Aardvark wombat');
        cy.get('#menuHolder [data-sel-role="searchAndReplaceOpenParent"]').should('have.text', 'Open parent in jContent').click();
        cy.get('@windowOpen').should('have.been.calledOnceWith', Cypress.sinon.match(new RegExp(`/jahia/jcontent/${siteKey}/en/content-folders/contents/snr$`)), '_blank', 'noopener');
        cy.get('table tbody input[type=checkbox]:checked').should('not.exist');

        openMenu('Aardvark wombat');
        cy.get('#menuHolder [data-sel-role="searchAndReplaceOpenInSidePanel"]').should('have.text', 'Open in side panel').click();
        cy.get('[data-sel-role="side-panel"]').should('be.visible');
        cy.get('table').should('be.visible');
        cy.contains('tr', 'Aardvark wombat').should('have.attr', 'data-snr-previewed', 'true');
        cy.contains('tr', 'Zebra wombat').should('not.have.attr', 'data-snr-previewed');
        cy.get('[data-sel-role="side-panel-close"]').click();
        cy.get('[data-sel-role="side-panel"]').should('not.exist');
        cy.get('table tbody tr[data-snr-previewed]').should('not.exist');

        openMenu('Aardvark wombat');
        cy.get('#menuHolder [data-sel-role="searchAndReplaceEdit"]').should('have.text', 'Edit').click();
        cy.get('#contenteditor-dialog-title').should('be.visible').and('contain.text', 'Aardvark wombat');
        cy.get('[data-sel-role="backButton"]').click();
        cy.get('#contenteditor-dialog-title').should('not.exist');
        cy.get('table').should('be.visible');
        // The content editor locks the item, and Back may leave the lock past the logout: a locked row cannot be selected
        gqlOk(asRoot(), 'mutation Clear($path: String!) { jcr { mutateNode(pathOrId: $path) { clearAllLocks } } }',
            {path: `/sites/${siteKey}/contents/snr/sort-aardvark`});

        cy.get('[role=search] button[aria-label="Reset"]').click();
        cy.get('input[placeholder="Enter text to search for..."]').type('globex{enter}');
        openMenu('Child about Globex', 'searchAndReplaceEditPage');
        cy.get('#menuHolder [data-sel-role="searchAndReplaceEditPage"]').should('have.text', 'Edit');
    });

    it('opens the parent of a media folder in the media of jContent, and offers no parent for the home page', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`, {
            onBeforeLoad: win => cy.stub(win, 'open').as('windowOpen')
        });
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('emu{enter}');
        cy.contains('tr', 'emu-photos').find('[data-snr-role="row-actions"]').click();
        cy.get('#menuHolder [data-sel-role="searchAndReplaceOpenParent"]').click();
        cy.get('@windowOpen').should('have.been.calledOnceWith', Cypress.sinon.match(new RegExp(`/jahia/jcontent/${siteKey}/en/media/files/snr-media$`)), '_blank', 'noopener');
        cy.get('[role=search] button[aria-label="Reset"]').click();
        cy.get('input[placeholder="Enter text to search for..."]').type('echidna{enter}');
        cy.contains('tr', 'Echidna home').find('[data-snr-role="row-actions"]').click();
        cy.get('#menuHolder .moonstone-menuItem').should($items => {
            expect([...$items].map(item => item.dataset.selRole)).to.deep.equal(['searchAndReplaceEditPage', 'searchAndReplaceOpenInSidePanel']);
        });
    });

    it('shows an eye with its tooltip on the row under the pointer, which opens the side panel in one click and leaves the selection as it was', () => {
        const eyeOf = (rowText: string) => cy.contains('tr', rowText).find('[data-snr-role="open-in-side-panel"]');

        search(admin, siteKey, 'wombat');
        cy.get('table tbody tr').should('have.length', 2);
        movePointerAway();
        cy.get('[data-snr-role="open-in-side-panel"]').should('have.length', 2).and('not.be.visible');

        // Before the first real press: after it, Chrome gives a focus by script no :focus-visible
        eyeOf('Aardvark wombat').focus();
        cy.focused().should('have.attr', 'data-snr-role', 'open-in-side-panel').closest('tr').should('contain.text', 'Aardvark wombat');
        eyeOf('Aardvark wombat').should('be.visible');
        eyeOf('Zebra wombat').should('not.be.visible');
        cy.focused().blur();
        eyeOf('Aardvark wombat').should('not.be.visible');

        cy.contains('tr', 'Aardvark wombat').find('[data-snr-role="row-actions"]').then($dots => {
            const dotsLeft = $dots[0].getBoundingClientRect().left;

            cy.contains('tr', 'Aardvark wombat').then(movePointerOver);
            eyeOf('Aardvark wombat').should('be.visible').and('have.attr', 'aria-label', 'Open in side panel');
            eyeOf('Zebra wombat').should('not.be.visible');
            cy.contains('tr', 'Aardvark wombat').find('[data-snr-role="row-actions"]').should($after => {
                expect($after[0].getBoundingClientRect().left, 'the three dots stay in place').to.eq(dotsLeft);
            });
        });
        eyeOf('Aardvark wombat').then(movePointerOver);
        cy.get('[role=tooltip]').should('be.visible').and('have.text', 'Open in side panel');

        // The focus that a synthetic click leaves would show the eye on its own
        eyeOf('Aardvark wombat').then(clickWithPointer);
        cy.get('[data-sel-role="side-panel"]').should('be.visible').and('contain.text', 'sort-aardvark');
        cy.get('[data-sel-role="side-panel"]').should($panel => {
            const doc = $panel[0].ownerDocument;
            const panel = $panel[0].getBoundingClientRect();
            const search = (doc.querySelector('section[aria-labelledby="snr-search-heading"]') as HTMLElement).getBoundingClientRect();
            const results = (doc.querySelector('section[aria-labelledby="snr-results-heading"]') as HTMLElement).getBoundingClientRect();
            const area = doc.querySelector('.moonstone-layoutContent') as HTMLElement;
            const padding = parseFloat(getComputedStyle(area).paddingTop) + parseFloat(getComputedStyle(area).paddingBottom);
            expect(panel.top, 'below the search card').to.be.at.least(search.bottom);
            expect(search.right, 'the search card keeps its width').to.be.at.least(panel.right - 1);
            expect(results.right, 'the results at its left').to.be.at.most(panel.left);
            expect(panel.top, 'level with the results').to.be.closeTo(results.top, 1);
            expect(panel.height, 'as high as the part in view').to.be.closeTo(area.clientHeight - padding, 2);
        });
        cy.contains('tr', 'Aardvark wombat').should('have.attr', 'data-snr-previewed', 'true');
        cy.get('table tbody input[type=checkbox]:checked').should('not.exist');
        movePointerAway();
        eyeOf('Zebra wombat').should('not.be.visible');
        eyeOf('Aardvark wombat').should('be.visible').then($eye => {
            const eye = $eye[0].getBoundingClientRect();
            const row = $eye.closest('tr')[0].getBoundingClientRect();
            expect(eye.top, 'in its row').to.be.at.least(row.top);
            expect(eye.bottom, 'in its row').to.be.at.most(row.bottom);
            expect(eye.right, 'in its row').to.be.at.most(row.right);
        });

        cy.contains('tr', 'Zebra wombat').find('input[type=checkbox]').click();
        cy.contains('tr', 'Zebra wombat').then(movePointerOver);
        eyeOf('Zebra wombat').click();
        cy.get('[data-sel-role="side-panel"]').should('contain.text', 'sort-zebra');
        cy.contains('tr', 'Zebra wombat').should('have.attr', 'data-snr-previewed', 'true').find('input[type=checkbox]').should('be.checked');
        cy.contains('tr', 'Aardvark wombat').find('input[type=checkbox]').should('not.be.checked');
        cy.get('[data-sel-role="side-panel-close"]').click();
        cy.get('[data-sel-role="side-panel"]').should('not.exist');

        cy.get('[role=search] button[aria-label="Reset"]').click();
        cy.get('input[placeholder="Enter text to search for..."]').type('quokka{enter}');
        cy.get('table tbody tr').filter(':contains("Quokka page")').should('have.length', 3);
        cy.contains('tr', 'jcr:description').then(movePointerOver);
        cy.contains('tr', 'jcr:description').find('[data-snr-role="open-in-side-panel"]').click();
        cy.get('[data-sel-role="side-panel"]').should('contain.text', 'snr-quokka');
        movePointerAway();
        cy.get('table tbody tr[data-snr-previewed]').should('have.length', 1).and('contain.text', 'jcr:description');
        cy.get('table tbody tr').filter(':contains("Quokka page")').not('[data-snr-previewed]').find('[data-snr-role="open-in-side-panel"]')
            .should('have.length', 2).and('not.be.visible');
        cy.get('[data-sel-role="side-panel-close"]').click();
        cy.get('table tbody tr[data-snr-previewed]').should('not.exist');
    });

    it('says in the results card that the side panel cannot open an item deleted since the search', () => {
        search(admin, siteKey, 'quoll');
        cy.get('table tbody tr').should('have.length', 1);
        gqlOk(asRoot(), 'mutation Delete($path: String!) { jcr { deleteNode(pathOrId: $path) } }', {path: `/sites/${siteKey}/contents/snr/den`});
        cy.get('[data-snr-role="side-panel-error"]').should('not.exist');
        cy.contains('tr', 'Quoll den').find('[data-snr-role="open-in-side-panel"]').then(clickWithPointer);
        cy.contains('tr', 'Quoll den').find('.moonstone-typography[title]').first().invoke('attr', 'title').then(name => {
            cy.get('[data-snr-role="side-panel-error"]').should('have.attr', 'role', 'alert')
                .and('have.text', `${name} could not be opened in the side panel`);
        });
    });

    it('says in the content type selector that the content types of the site could not be loaded', () => {
        answerWithError('GetSiteNodeTypesQuery', 'Unavailable');
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').contains('button', 'Content type').click();
        cy.get('[role=dialog][data-filter="contentType"]').within(() => {
            cy.get('[data-snr-role="content-types-error"]').should('have.text', 'The content types of the site could not be loaded');
            cy.contains('No content type matches the search').should('not.exist');
        });
    });

    it('empties the term, the results and the selection with the cross of the search field, and keeps the filters for the next search', () => {
        const zebraPath = `/sites/${siteKey}/contents/snr/sort-zebra`;
        search(admin, siteKey, 'wombat');
        cy.get('table tbody tr').should('have.length', 2);
        cy.contains('button', 'Clear Search').should('not.exist');
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').contains('button', 'Path').click();
        cy.get('[role=dialog][data-filter="path"] input').type(`${zebraPath}{enter}`);
        cy.get('[role=dialog][data-filter="path"]').should('not.exist');
        cy.get('table tbody tr').should('have.length', 2);
        cy.contains('tr', 'Aardvark wombat').find('input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
        cy.get('[role=search] button[aria-label="Reset"]').click();
        cy.get('input[placeholder="Enter text to search for..."]').should('have.value', '');
        cy.get('table').should('not.exist');
        cy.get('[data-snr-role="replace"]').should('not.exist');
        cy.get('[data-snr-role="selected-count"]').should('not.exist');
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').should('have.class', 'moonstone-filled').and('contain.text', zebraPath);
        cy.get('input[placeholder="Enter text to search for..."]').type('wombat{enter}');
        cy.get('table tbody tr').should('have.length', 1).and('contain.text', 'Zebra wombat');
        cy.get('table tbody input[type=checkbox]:checked').should('not.exist');
        cy.get('[data-snr-role="selected-count"]').should('not.exist');
    });

    it('shows a match that cannot be replaced with its reason, and does not let its row be selected', () => {
        search(admin, siteKey, 'cafe');
        cy.contains('tr', 'Le Café du coin').as('row');
        cy.get('@row').should('have.attr', 'data-snr-replaceable', 'false');
        cy.get('@row').contains('only inside markup, with other accents or apostrophes, or split by formatting').should('be.visible');
        cy.get('@row').find('input[type=checkbox]').should('have.css', 'pointer-events', 'none').and('not.be.checked');
        cy.get('[data-snr-role="replace"]').should('be.disabled');
    });

    it('shows a match far into its value in an excerpt that starts with an ellipsis', () => {
        search(admin, siteKey, 'dunnart');
        cy.get('table tbody tr').should('have.length', 1).find('mark').should('have.text', 'dunnart')
            .closest('td').invoke('text').should('match', /^…[^…]*dunnart/);
    });

    it('lists the system name and a reference as rows that cannot be selected, which filters and sorting treat as any row', () => {
        search(admin, siteKey, 'agence');
        cy.get('table tbody tr').should('have.length', 2);
        cy.contains('tr', 'System name').as('systemName');
        cy.get('@systemName').should('have.attr', 'data-snr-replaceable', 'false');
        cy.get('@systemName').contains('system name, which a replacement does not change').should('be.visible');
        cy.get('@systemName').find('mark').should('have.text', 'agence');
        cy.contains('tr', 'j:node').as('reference');
        cy.get('@reference').should('have.attr', 'data-snr-replaceable', 'false');
        cy.get('@reference').contains('reference to an item whose system name or title holds the term').should('be.visible');
        cy.get('@reference').should('contain.text', `${siteKey}/contents/offices/agence-paris`);
        cy.get('@reference').contains('td', 'j:node').click();
        cy.get('@systemName').contains('td', 'System name').click();
        cy.get('table tbody input[type=checkbox]:checked').should('not.exist');
        cy.get('[data-snr-role="replace"]').should('be.disabled');
        cy.get('table tbody tr').first().should('contain.text', 'System name');
        cy.contains('table thead th', 'Property').click();
        cy.get('table tbody tr').first().should('contain.text', 'j:node').and('not.contain.text', 'System name');
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').contains('button', 'Content type').click();
        cy.get('[role=dialog][data-filter="contentType"]').within(() => {
            cy.get('input[value="jnt:contentReference"]').check();
            cy.contains('button', 'Close').click();
        });
        cy.get('[data-snr-role="search"]').click();
        cy.get('table tbody tr').should('have.length', 1).and('contain.text', 'j:node');
    });

    it('renders rich text from the repository as text: no handler, link or style survives', () => {
        search(admin, siteKey, 'quokka');
        cy.contains('tr', 'Quokka').as('row');
        cy.get('@row').find('mark').should('contain.text', 'Quokka');
        cy.get('@row').find('mark').closest('td').find('img, svg, [style], [onerror], [href]').should('not.exist');
        cy.window().its('snrXss').should('be.undefined');
    });
});
