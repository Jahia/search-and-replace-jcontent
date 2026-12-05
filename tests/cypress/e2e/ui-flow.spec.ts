import {Dropdown, deleteUser, getComponentByAttr} from '@jahia/cypress';
import {TestUser, addNodeTree, asRoot, createTestSite, createTestUser, deleteTestSite, gqlOk, readProperty, uuidOf} from '../support/snr';
import {clickWithPointer, movePointerAway, movePointerOver} from '../support/pointer';

/**
 * The primary flow in the jContent app, as a site administrator: search, select a row (one property of
 * one item), preview on the server, replace, read the result. Kept apart from the API specs: a back-office login takes a licence
 * seat, and on an instance with no free seat Jahia answers 503 "License terms violation" to this spec
 * only (the API specs, and the mutation check that reads them, are not affected).
 */
// Rich text an editor could save: a handler, a javascript: link inside SVG, a style attribute
const HOSTILE_HTML = '<p style="position:fixed;inset:0">Quokka <img src="x" onerror="window.snrXss=1">'
    + '<svg><a xlink:href="javascript:window.snrXss=2"><text>link</text></a></svg> facts</p>';

// More items than one page of the preview, which shows 20. Their names do not hold the term, or each would add a System name row.
const PAGER_ITEMS = Array.from({length: 25}, (_, index) => String(index + 1).padStart(2, '0'));

// Rich text with the term in its text twice, and in a class and a link, which a replacement never changes
const RICH_BETTONG = '<p class="bettong">Bettong <a href="https://example.com/bettong">bettong</a> nest</p>';

type GraphqlOperation = {operationName?: string; variables?: {properties?: Array<{nodeUuid: string}>; replacementTerm?: string}};

/** The operation of a GraphQL request that has this name */
const operationOf = (body: GraphqlOperation | GraphqlOperation[], name: string): GraphqlOperation | undefined =>
    ([] as GraphqlOperation[]).concat(body).find(op => op?.operationName === name);

/** The items whose preview a GraphQL request asks for */
const previewedItems = (body: GraphqlOperation | GraphqlOperation[]): string[] =>
    [...new Set((operationOf(body, 'PreviewReplaceQuery')?.variables?.properties || []).map(property => property.nodeUuid))];

describe('Search and replace - jContent app', () => {
    const siteKey = 'snr-ui';
    const pagePath = `/sites/${siteKey}/home/snr-page`;
    const childPath = `${pagePath}/snr-child`;
    // Longer than the 80 characters a preview header shows of a path; the name of the item does not hold
    // the term "platypus", which would add a row for its system name
    const deepFolders = ['snr-folder-with-a-long-name-for-the-path', 'a-second-folder-with-a-long-name-inside'];
    const deepPath = `/sites/${siteKey}/contents/${deepFolders.join('/')}/monotreme`;
    const admin: TestUser = {username: 'snr-ui-admin', password: 'snrAdmin1234'};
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
        // Two rows, with one occurrence in the title and two in the description, one of them in another case
        addNodeTree(`/sites/${siteKey}/home`, {
            name: 'snr-marsupial', type: 'jnt:page',
            props: [
                {name: 'j:templateName', value: 'simple'},
                {name: 'jcr:title', language: 'en', value: 'Bettong page'},
                {name: 'jcr:description', language: 'en', value: 'The bettong digs; a Bettong eats truffles'}
            ]
        });
        // One item, three rows: its title, its description and its system name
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
                {name: 'howl', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'Dingo howls at night'}]},
                {name: 'rich-marsupial', primaryNodeType: 'jnt:bigText', properties: [{name: 'text', language: 'en', value: RICH_BETTONG}]},
                {name: 'long-name', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: `The bilby ${'digs long burrows in the red sand of the desert, '.repeat(8)}`}]}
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
                name: `bird-${number}`, primaryNodeType: 'jnt:text',
                properties: [{name: 'text', language: 'en', value: `Kiwi bird ${number}`}]
            }))
        });
        // An item found by its system name only, and a content reference to it, which the index does not find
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
    });

    // A back-office login holds a licence seat until its session expires (60 min): sign out.
    afterEach(() => cy.logout());

    after(() => {
        deleteUser(admin.username);
        deleteTestSite(siteKey);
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

    it('starts the search language on the language of the switcher, and follows the switcher', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/fr/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible');
        cy.get('[aria-label="Content language"]').should('contain.text', '(fr)');
        getComponentByAttr(Dropdown, 'data-cm-role', 'language-switcher').select('English');
        cy.get('[aria-label="Content language"]').should('contain.text', '(en)');
        // The editor can still search another language than the switcher's
        getComponentByAttr(Dropdown, 'aria-label', 'Content language').select('French (fr)');
        cy.get('[aria-label="Content language"]').should('contain.text', '(fr)');
        getComponentByAttr(Dropdown, 'data-cm-role', 'language-switcher').should('contain.text', 'en');
    });

    it('shows one row per matching property, and replaces the selected property only', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('globex{enter}');
        // The page gives a row for its title and one for its description; the sub-page a row of its own
        cy.get('table tbody tr').should('have.length', 3);
        cy.contains('table thead th', 'Property').should('be.visible');
        cy.get('table tbody tr').filter(':contains("Globex page")').should('have.length', 2);
        cy.contains('tr', 'jcr:description').should('contain.text', 'Globex page').find('input[type=checkbox]').click();
        cy.contains('3 results').should('be.visible');
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type('Initech');
        cy.get('[data-snr-role="preview"]').click();
        // The result is folded: its header names the item and its type, counts the occurrences replaced and their properties, and gives its path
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

    it('puts the Search button at the right end of the line of the filter bar, the last line of the search card', () => {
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
        // Clicks as an editor does: no force, so a button that cannot be clicked fails the test
        cy.get('[data-snr-role="search"]').should('be.enabled').click();
        cy.get('table tbody tr').should('have.length', 2);
        checkPlace();
        // No chip sums up the search: the field, the language list and the options show it
        cy.get('section[aria-labelledby="snr-search-heading"] .moonstone-chip').should('not.exist');
    });

    it('finds and replaces the term in its case only once Match case is checked', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        // The search row holds the language list, then the field, which takes the free width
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
        // Match case sits on the line below, just before the option to find parts of words
        cy.contains('label', 'Match case').next('label').find('#search-and-replace-deep-search-label').should('exist');
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('Quasar{enter}');
        cy.get('table tbody tr').should('have.length', 2);
        // Clicks as an editor does: no force, so a control that cannot be clicked fails the test
        cy.contains('label', 'Match case').find('input[type=checkbox]').should('not.be.checked').click();
        cy.contains('label', 'Match case').find('input[type=checkbox]').should('be.checked');
        cy.get('table tbody tr').should('have.length', 1).and('contain.text', 'Quasar lights, quasar dust');
        cy.get('table tbody tr').first().find('input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type('Pulsar');
        cy.get('[data-snr-role="preview"]').click();
        // One occurrence in its case, in singular forms: "quasar dust" and "a quasar far away" count nothing
        cy.get('[data-snr-role="preview-summary"]').should('have.text', '1 occurrence in 1 property in 1 content item');
        cy.contains('[role=dialog] [data-snr-role="preview-item"] button', 'Quasar lights').should('have.text', 'Quasar lights, quasar dust Simple text 1 occurrence in 1 property');
        cy.contains('[role=dialog] [data-snr-role="preview-item"] button', 'Quasar lights').click();
        cy.get('[role=dialog]').contains('Pulsar lights, quasar dust').should('be.visible');
        cy.get('[data-snr-role="run-replace"]').click();
        cy.contains('Replace completed successfully!').should('be.visible');
        readProperty(`/sites/${siteKey}/contents/snr/case-title`, 'text', 'en').its('value').should('eq', 'Pulsar lights, quasar dust');
        readProperty(`/sites/${siteKey}/contents/snr/case-lower`, 'text', 'en').its('value').should('eq', 'a quasar far away');
    });

    it('opens one dialog close to the size of the screen, and folds each result of the preview until a click', () => {
        cy.viewport(1440, 900);
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('wombat{enter}');
        cy.get('table tbody tr').should('have.length', 2);
        cy.contains('tr', 'Aardvark wombat').find('input[type=checkbox]').click();
        cy.contains('tr', 'Zebra wombat').find('input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '2 selected');
        cy.get('[data-snr-role="replace"]').click();
        // 32 px from each edge of the screen, from the start, and above jContent's primary nav (56 px wide)
        cy.get('[role=dialog]').should($dialog => {
            const dialog = $dialog[0].getBoundingClientRect();
            const atLeftEdge = $dialog[0].ownerDocument.elementFromPoint(dialog.left + 8, dialog.top + 40);
            expect(dialog.width, 'width').to.be.closeTo(1440 - 64, 1);
            expect(dialog.height, 'height').to.be.closeTo(900 - 64, 1);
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
        // A click unfolds one result, with its values before and after; the other stays folded
        cy.contains('[role=dialog] [data-snr-role="preview-item"] button', 'Aardvark wombat').click();
        cy.contains('[role=dialog] [data-snr-role="preview-item"] button', 'Aardvark wombat').should('have.attr', 'aria-expanded', 'true');
        cy.get('[role=dialog]').contains('Aardvark numbat').should('be.visible');
        // A property: its label and its technical name, a size above the summary of the header, then the
        // current value left of the new one, with no Before or After badge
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
        // A second click folds it again
        cy.contains('[role=dialog] [data-snr-role="preview-item"] button', 'Aardvark wombat').click();
        cy.get('[role=dialog]').contains('Aardvark numbat').should('not.be.visible');
        cy.contains('button', 'Cancel').click();
        cy.get('[role=dialog]').should('not.exist');
        readProperty(`/sites/${siteKey}/contents/snr/sort-aardvark`, 'text', 'en').its('value').should('eq', 'Aardvark wombat');
    });

    it('holds the terms above the preview, previews on Enter, and replaces only the term of the preview shown', () => {
        cy.viewport(1440, 900);
        cy.intercept('POST', '**/modules/graphql', req => {
            if (operationOf(req.body, 'ReplaceInNodesMutation')) {
                req.alias = 'replace';
            }
        });
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('dingo{enter}');
        cy.get('table tbody tr').should('have.length', 1).find('input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
        cy.get('[data-snr-role="replace"]').click();
        // One dialog: a card with the terms and the Preview button, and the preview card below it
        cy.get('[role=dialog] [data-snr-role="replace-terms"]').as('terms').find('h3').should('have.text', 'Replace in 1 property');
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
        // Before the first preview, the preview card says what Preview does, and Replace waits
        cy.get('[data-snr-role="replace-preview"]').should('contain.text', 'Click Preview, or press Enter in the replacement field');
        cy.get('[data-snr-role="preview-item"]').should('not.exist');
        // Big buttons; Preview is the primary button of the terms, and Replace the main call to action of the footer
        cy.get('[data-snr-role="preview"], [data-snr-role="cancel-replace"], [data-snr-role="run-replace"]')
            .should('have.length', 3)
            .each($button => expect($button, $button.text()).to.have.attr('data-size', 'big'));
        cy.get('[data-snr-role="preview"]').should('have.attr', 'data-color', 'accent').and('have.attr', 'data-variant', 'default');
        cy.get('[data-snr-role="run-replace"]').should('be.disabled').and('have.text', 'Replace').and('have.attr', 'data-color', 'accent')
            .and('have.attr', 'data-variant', 'default');
        // Enter in the field previews
        cy.get('#snr-replacement-term').should('be.focused').type('dhole{enter}');
        cy.get('[role=dialog] [data-snr-role="preview-item"]').should('have.length', 1);
        cy.get('[data-snr-role="run-replace"]').should('be.enabled');
        // Another term: the preview is out of date, and Replace waits for the next preview
        cy.get('#snr-replacement-term').clear().type('thylacine');
        cy.get('[data-snr-role="preview-outdated"]').should('be.visible');
        cy.get('[data-snr-role="run-replace"]').should('be.disabled');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[data-snr-role="preview-outdated"]').should('not.exist');
        cy.contains('[role=dialog] [data-snr-role="preview-item"] button', 'Dingo howls at night').click();
        cy.get('[role=dialog]').contains('thylacine howls at night').should('be.visible');
        cy.get('[data-snr-role="run-replace"]').should('be.enabled').click();
        cy.wait('@replace').its('request.body').then(body => {
            expect(operationOf(body, 'ReplaceInNodesMutation')?.variables?.replacementTerm, 'the term of the preview shown').to.eq('thylacine');
        });
        // The result shows in the same dialog, at the same size
        cy.get('[role=dialog]').contains('Replace completed successfully!').should('be.visible');
        cy.get('[role=dialog]').invoke('outerWidth').should('be.closeTo', 1440 - 64, 1);
        readProperty(`/sites/${siteKey}/contents/snr/howl`, 'text', 'en').its('value').should('eq', 'thylacine howls at night');
        cy.get('[role=dialog]').contains('button', 'Close').click();
        cy.get('[role=dialog]').should('not.exist');
    });

    it('keeps a long name on the line of its chevron in the preview, cut with an ellipsis', () => {
        cy.viewport(1440, 900);
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('bilby{enter}');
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
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('platypus{enter}');
        cy.get('table tbody tr').should('have.length', 1).find('input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type('echidna');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[role=dialog] [data-snr-role="preview-item"]').should('have.length', 1).as('item');
        // The badge gives the label of the type, and its node type on hover
        cy.get('@item').find('[data-snr-role="preview-item-type"]').should('have.text', 'Simple text').and('have.attr', 'title', 'jnt:text');
        // The path keeps its end, from a folder, and gives the whole path on hover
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
        // Folded until a click on its header
        cy.get('[role=dialog]').contains('echidna eggs').should('not.be.visible');
        cy.get('@item').find('button[aria-expanded]').should('have.attr', 'aria-expanded', 'false').click();
        cy.get('@item').find('button[aria-expanded]').should('have.attr', 'aria-expanded', 'true');
        cy.get('[role=dialog]').contains('echidna eggs').should('be.visible');
        cy.contains('button', 'Cancel').click();
        cy.get('[role=dialog]').should('not.exist');
        readProperty(deepPath, 'text', 'en').its('value').should('eq', 'Platypus eggs');
    });

    it('counts the occurrences replaced per item and for the whole selection, in the text of rich text only', () => {
        // The answer of the summary leaves the preview's in place: no second preview request
        let previewRequests = 0;
        cy.intercept('POST', '**/modules/graphql', req => {
            if (operationOf(req.body, 'PreviewReplaceQuery')) {
                previewRequests += 1;
            }
        });
        cy.viewport(1440, 900);
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('bettong{enter}');
        cy.get('table tbody tr').should('have.length', 3);
        cy.get('table thead input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '3 selected');
        cy.get('[data-snr-role="replace"]').should('have.text', 'Replace with…').click();
        cy.get('[data-snr-role="replace-preview"]').should('be.visible');
        cy.get('[data-snr-role="preview-summary"]').should('not.exist');
        cy.get('input[placeholder="Enter replacement text..."]').type('Potoroo');
        cy.get('[data-snr-role="preview"]').click();
        // At the top of the preview card, right under its heading
        cy.get('[data-snr-role="replace-preview"] h3').next()
            .should('have.attr', 'data-snr-role', 'preview-summary')
            .and('have.text', '5 occurrences in 3 properties in 2 content items');
        // Per item: the occurrences replaced, and the properties that hold them
        cy.contains('[role=dialog] [data-snr-role="preview-item"]', marsupialPath)
            .find('button[aria-expanded] > :last-child').should('have.text', '3 occurrences in 2 properties');
        cy.contains('[role=dialog] [data-snr-role="preview-item"]', richPath)
            .find('button[aria-expanded] > :last-child').should('have.text', '2 occurrences in 1 property');
        cy.get('[role=dialog] [data-snr-role="preview-item"]').should('have.length', 2).then(() => {
            expect(previewRequests, 'preview requests').to.eq(1);
        });
        // Nothing is written until Replace
        cy.get('[data-snr-role="cancel-replace"]').click();
        cy.get('[role=dialog]').should('not.exist');
        readProperty(marsupialPath, 'jcr:description', 'en').its('value').should('eq', 'The bettong digs; a Bettong eats truffles');
        readProperty(richPath, 'text', 'en').its('value').should('eq', RICH_BETTONG);
    });

    it('says why the summary of the whole selection failed, and keeps Replace disabled', () => {
        // The answer the server gives a selection of more than 2000 properties; jContent batches the summary with the preview
        cy.intercept('POST', '**/modules/graphql', req => {
            const index = ([] as GraphqlOperation[]).concat(req.body).findIndex(op => op?.operationName === 'PreviewReplaceSummaryQuery');
            if (index >= 0) {
                req.continue(res => {
                    const refusal = {data: null, errors: [{message: 'At most 2000 properties per call'}]};
                    res.body = Array.isArray(res.body) ? res.body.map((answer: unknown, answerIndex: number) => (answerIndex === index ? refusal : answer)) : refusal;
                });
            }
        });
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('wombat{enter}');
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

    it('previews one page of items at a time, and replaces the items of every page', () => {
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
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('kiwi{enter}');
        cy.get('table tbody tr').should('have.length', PAGER_ITEMS.length);
        // The header checkbox selects the rows of the page of the table: all of them
        cy.get('table thead input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', `${PAGER_ITEMS.length} selected`);
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type('Takahe');
        cy.get('[data-snr-role="preview"]').click();
        // The server computes the 20 items of the first page only
        cy.wait('@preview').its('request.body').then(body => expect(previewedItems(body)).to.have.length(20));
        cy.get('[role=dialog] [data-snr-role="preview-item"]').should('have.length', 20);
        // The summary counts every page, not only the 20 items shown
        cy.get('[data-snr-role="preview-summary"]').should('have.text', `${PAGER_ITEMS.length} occurrences in ${PAGER_ITEMS.length} properties in ${PAGER_ITEMS.length} content items`);
        cy.get('[role=dialog]').contains(`The replacement applies to the ${PAGER_ITEMS.length} selected items, on every page.`).should('be.visible');
        cy.get('[role=dialog]').contains(`1-20 of ${PAGER_ITEMS.length}`).should('be.visible');
        cy.get('[role=dialog] [data-testid="pagination-button-next-page"]').click();
        cy.wait('@preview').its('request.body').then(body => expect(previewedItems(body)).to.have.length(5));
        cy.get('[role=dialog] [data-snr-role="preview-item"]').should('have.length', 5);
        cy.get('[role=dialog]').contains(`21-25 of ${PAGER_ITEMS.length}`).should('be.visible');
        cy.get('[data-snr-role="preview-summary"]').should('have.text', `${PAGER_ITEMS.length} occurrences in ${PAGER_ITEMS.length} properties in ${PAGER_ITEMS.length} content items`)
            .then(() => expect(searchesAfterPreview, 'searches sent again after a page of the preview').to.eq(0));
        cy.get('[data-snr-role="run-replace"]').click();
        cy.contains('Replace completed successfully!').should('be.visible');
        // Every selected item changed, those of the first page as those of the second
        PAGER_ITEMS.forEach(number => {
            readProperty(`/sites/${siteKey}/contents/pager/bird-${number}`, 'text', 'en').its('value').should('eq', `Takahe bird ${number}`);
        });
    });

    it('uses the full width of the panel', () => {
        cy.viewport(1900, 1000);
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('globex{enter}');
        // the title of the page and the child page still match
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

    it('sorts the results by a column, and shows the Moonstone pagination under the table, 100 rows per page', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('wombat{enter}');
        cy.get('table tbody tr').should('have.length', 2);
        // Sorted by name at first; a click on the header reverses the order
        cy.contains('table thead th', 'Name').should('have.attr', 'aria-sort', 'ascending');
        cy.get('table tbody tr').first().should('contain.text', 'Aardvark wombat');
        cy.contains('table thead th', 'Name').click();
        cy.contains('table thead th', 'Name').should('have.attr', 'aria-sort', 'descending');
        cy.get('table tbody tr').first().should('contain.text', 'Zebra wombat');
        cy.contains('table thead th', 'Modified').click();
        cy.contains('table thead th', 'Modified').should('have.attr', 'aria-sort');
        cy.contains('table thead th', 'Name').should('not.have.attr', 'aria-sort');
        // The pagination is the next element after the table, not inside it
        cy.get('table').next().should('contain.text', '1-2 of 2').and('contain.text', 'Rows per page');
        // 100 rows per page by default
        cy.get('table').next().find('[data-testid="pagination-dropdown-items-per-page"] [role=listbox]').should('have.attr', 'aria-label', '100');
        // No module CSS changes the rows: Moonstone draws them 48 px high
        cy.get('table tbody tr').first().invoke('outerHeight').should('eq', 48);
    });

    it('filters the results with the filter bar of the search card: a path set before the search, then a content type', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible');
        // The bar shows before any search, in the search card, below the option to find parts of words
        cy.get('section[aria-labelledby="snr-search-heading"] [data-snr-role="filter-bar"]').should('be.visible').then($bar => {
            const bar = $bar[0].getBoundingClientRect();
            cy.get('#search-and-replace-deep-search-label').closest('label').should($option => {
                expect(bar.top, 'below the option').to.be.at.least($option[0].getBoundingClientRect().bottom);
            });
        });
        cy.contains('button', /^Filters/).should('not.exist');
        // Content type and path are always in the bar, as empty chips; the dates are in Add filter
        cy.get('[data-snr-role="filter-bar"] [data-filter]').should('have.length', 2).then($chips => {
            expect([...$chips].map(chip => chip.dataset.filter)).to.deep.equal(['contentType', 'path']);
        });
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').should('have.class', 'moonstone-empty').and('have.text', 'Content type');
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').should('have.class', 'moonstone-empty').and('have.text', 'Path');
        cy.get('[data-snr-role="filter-bar"]').contains('button', 'Add filter').click();
        cy.get('.moonstone-collectionBar_addFilterMenu [data-filter]').then($items => {
            expect([...$items].map(item => item.dataset.filter)).to.deep.equal(['created', 'modified']);
        });
        // A click outside the menu closes it
        cy.get('.moonstone-menu_overlay').click();
        cy.get('.moonstone-collectionBar_addFilterMenu').should('not.exist');
        // Clicks as an editor does: no force, so a control that cannot be clicked fails the test.
        // A path set before the search applies to the first search
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').contains('button', 'Path').click();
        cy.get('[role=dialog][data-filter="path"] input').type(`/sites/${siteKey}/contents/snr/sort-zebra{enter}`);
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').should('contain.text', `/sites/${siteKey}/contents/snr/sort-zebra`);
        cy.get('table').should('not.exist');
        // No results yet, so no filter waits for the search
        cy.get('[data-snr-role="filters-pending"]').should('not.exist');
        cy.get('input[placeholder="Enter text to search for..."]').type('wombat{enter}');
        cy.get('table tbody tr').should('have.length', 1).and('contain.text', 'Zebra wombat');
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"] button[aria-label="Clear the Path filter"]').click();
        // A cleared chip stays in the bar, empty; the next search applies it
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').should('have.class', 'moonstone-empty');
        cy.get('table tbody tr').should('have.length', 1);
        cy.get('[data-snr-role="search"]').click();
        cy.get('table tbody tr').should('have.length', 2);
        // A content type with no match leaves the bar in place, so the filter can change
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').contains('button', 'Content type').click();
        cy.get('[role=dialog][data-filter="contentType"]').within(() => {
            cy.get('input[value="jnt:bigText"]').check();
            cy.contains('button', 'Close').click();
        });
        cy.get('[data-snr-role="search"]').click();
        cy.contains('No Matches Found').should('be.visible');
        // Clear filters of the empty results empties the bar and runs the search again
        cy.get('[data-snr-role="clear-filters"]').click();
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').should('have.class', 'moonstone-empty');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('[data-snr-role="filters-pending"]').should('not.exist');
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').contains('button', 'Content type').click();
        cy.get('[role=dialog][data-filter="contentType"]').within(() => {
            cy.get('input[value="jnt:bigText"]').check();
            cy.get('input[value="jnt:text"]').check();
            cy.contains('button', 'Close').click();
        });
        cy.get('[data-snr-role="search"]').click();
        cy.get('table tbody tr').should('have.length', 2);
        // Clear all empties the bar only: the results stay until the next search
        cy.get('[data-snr-role="filter-bar"]').contains('button', 'Clear all').click();
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').should('have.class', 'moonstone-empty');
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').should('have.class', 'moonstone-empty');
        cy.get('[data-snr-role="filter-bar"]').contains('button', 'Clear all').should('not.exist');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('[data-snr-role="filters-pending"]').should('have.text', 'Click Search to apply the filters');
    });

    it('keeps the results and the selection when a filter changes, and applies the filters at the next search', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('wombat{enter}');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('[data-snr-role="filters-pending"]').should('not.exist');
        cy.contains('tr', 'Aardvark wombat').find('input[type=checkbox]').click();
        cy.get('table tbody input[type=checkbox]:checked').should('have.length', 1);
        // A value picked shows on its chip at once, and the selector has no Apply button
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').contains('button', 'Path').click();
        cy.get('[role=dialog][data-filter="path"] input').type(`/sites/${siteKey}/contents/snr/sort-zebra`);
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').should('contain.text', `/sites/${siteKey}/contents/snr/sort-zebra`);
        cy.get('[role=dialog][data-filter="path"]').within(() => {
            cy.contains('button', 'Apply').should('not.exist');
            cy.contains('button', 'Close').click();
        });
        cy.get('[role=dialog][data-filter="path"]').should('not.exist');
        // The results and the selection stay, and a line says how to apply the filter
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('table tbody input[type=checkbox]:checked').should('have.length', 1);
        cy.get('[data-snr-role="filters-pending"]').should('be.visible').and('have.text', 'Click Search to apply the filters');
        // The bar back as it was at the search hides the line
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"] button[aria-label="Clear the Path filter"]').click();
        cy.get('[data-snr-role="filters-pending"]').should('not.exist');
        cy.get('table tbody input[type=checkbox]:checked').should('have.length', 1);
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').contains('button', 'Path').click();
        cy.get('[role=dialog][data-filter="path"] input').type(`/sites/${siteKey}/contents/snr/sort-zebra{enter}`);
        cy.get('[role=dialog][data-filter="path"]').should('not.exist');
        cy.get('[data-snr-role="filters-pending"]').should('be.visible');
        // Search applies the bar, and a new search starts with no row selected
        cy.get('[data-snr-role="search"]').click();
        cy.get('table tbody tr').should('have.length', 1).and('contain.text', 'Zebra wombat');
        cy.get('table tbody input[type=checkbox]:checked').should('not.exist');
        cy.get('[data-snr-role="filters-pending"]').should('not.exist');
    });

    it('runs the search with one click on Search while a filter selector is open', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('quokka{enter}');
        // The three rows of the Quokka page, and the rich text
        cy.get('table tbody tr').should('have.length', 4);
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').contains('button', 'Content type').click();
        cy.get('[role=dialog][data-filter="contentType"] input[value="jnt:bigText"]').check();
        cy.get('[data-snr-role="filters-pending"]').should('be.visible');
        // The selector stays open, and its overlay lies over Search
        cy.get('[role=dialog][data-filter="contentType"]').should('be.visible');
        cy.get('[data-snr-role="search"]').should($search => {
            const box = $search[0].getBoundingClientRect();
            const top = $search[0].ownerDocument.elementFromPoint(box.left + (box.width / 2), box.top + (box.height / 2));
            expect(top?.classList.contains('moonstone-collectionBar_overlay'), 'the overlay of the selector over Search').to.equal(true);
        });
        // One click of the real pointer closes the selector and runs the search with the type picked
        cy.get('[data-snr-role="search"]').then(clickWithPointer);
        cy.get('[role=dialog][data-filter="contentType"]').should('not.exist');
        cy.get('table tbody tr').should('have.length', 1).and('not.contain.text', 'Quokka page');
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').should('not.have.class', 'moonstone-empty');
        cy.get('[data-snr-role="filters-pending"]').should('not.exist');
    });

    it('says to click Search to apply the filters only while Search can run', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('wombat{enter}');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('[data-snr-role="filter-bar"] [data-filter="path"]').contains('button', 'Path').click();
        cy.get('[role=dialog][data-filter="path"] input').type(`/sites/${siteKey}/contents/snr/sort-zebra{enter}`);
        cy.get('[role=dialog][data-filter="path"]').should('not.exist');
        cy.get('[data-snr-role="filters-pending"]').should('be.visible');
        // An empty field greys Search out: the line goes, and the results stay
        cy.get('input[placeholder="Enter text to search for..."]').clear();
        cy.get('[data-snr-role="search"]').should('be.disabled');
        cy.get('[data-snr-role="filters-pending"]').should('not.exist');
        cy.get('table tbody tr').should('have.length', 2);
        // A term again: Search can run, and the line is back
        cy.get('input[placeholder="Enter text to search for..."]').type('wombat');
        cy.get('[data-snr-role="search"]').should('be.enabled');
        cy.get('[data-snr-role="filters-pending"]').should('be.visible');
    });

    it('shows the Replace with button above the results table, at its right edge: greyed out until a row is selected, the count in the chip', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('wombat{enter}');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('[data-snr-role="replace"]').should('be.visible').and('be.disabled').and('have.text', 'Replace with…');
        cy.get('[data-snr-role="selected-count"]').should('not.exist');
        // Clicks as an editor does: no force, so a checkbox that cannot be clicked fails the test
        cy.contains('tr', 'Aardvark wombat').find('input[type=checkbox]').click();
        cy.get('[data-snr-role="replace"]').should('be.enabled').and('have.text', 'Replace with…');
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
        cy.contains('tr', 'Zebra wombat').find('input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '2 selected');
        cy.get('[data-snr-role="replace"]').should('be.enabled').and('have.text', 'Replace with…').then($button => {
            const button = $button[0].getBoundingClientRect();
            cy.get('table').should($table => {
                const table = $table[0].getBoundingClientRect();
                expect(button.bottom, 'above the table').to.be.at.most(table.top);
                expect(Math.abs(table.right - button.right), 'at the right edge of the table').to.be.lessThan(2);
            });
        });
        // A click of the real pointer opens the dialog: its heading counts the properties, and only its last button replaces
        cy.get('[data-snr-role="replace"]').then(clickWithPointer);
        cy.get('[role=dialog] [data-snr-role="replace-terms"] h3').should('have.text', 'Replace in 2 properties');
        cy.get('[data-snr-role="run-replace"]').should('have.text', 'Replace');
        cy.get('[data-snr-role="cancel-replace"]').click();
        cy.get('[role=dialog]').should('not.exist');
        // Not in the header of the screen any more
        cy.get('.moonstone-header').contains('button', /Replace/).should('not.exist');
        cy.contains('tr', 'Aardvark wombat').find('input[type=checkbox]').click();
        cy.contains('tr', 'Zebra wombat').find('input[type=checkbox]').click();
        cy.get('[data-snr-role="replace"]').should('be.disabled').and('have.text', 'Replace with…');
        cy.get('[data-snr-role="selected-count"]').should('not.exist');
        // The same click of the real pointer on the greyed-out button opens nothing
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
        // The Path column holds the path only
        cy.contains('tr', 'Aardvark wombat').should('contain.text', `/sites/${siteKey}/contents/snr/sort-aardvark`).find('a').should('not.exist');

        // Open the parent: the jContent folder of the item, in a new tab
        openMenu('Aardvark wombat');
        cy.get('#menuHolder [data-sel-role="searchAndReplaceOpenParent"]').should('have.text', 'Open parent in jContent').click();
        cy.get('@windowOpen').should('have.been.calledOnceWith', Cypress.sinon.match(new RegExp(`/jahia/jcontent/${siteKey}/en/content-folders/contents/snr$`)), '_blank', 'noopener');
        // The menu does not select the row
        cy.get('table tbody input[type=checkbox]:checked').should('not.exist');

        // Open in the side panel: the results stay beside it, and its own button closes it
        openMenu('Aardvark wombat');
        cy.get('#menuHolder [data-sel-role="searchAndReplaceOpenInSidePanel"]').should('have.text', 'Open in side panel').click();
        cy.get('[data-sel-role="side-panel"]').should('be.visible');
        cy.get('table').should('be.visible');
        cy.contains('tr', 'Aardvark wombat').should('have.attr', 'data-snr-previewed', 'true');
        cy.contains('tr', 'Zebra wombat').should('not.have.attr', 'data-snr-previewed');
        cy.get('[data-sel-role="side-panel-close"]').click();
        cy.get('[data-sel-role="side-panel"]').should('not.exist');
        cy.get('table tbody tr[data-snr-previewed]').should('not.exist');

        // Edit: Content Editor opens on the item
        openMenu('Aardvark wombat');
        cy.get('#menuHolder [data-sel-role="searchAndReplaceEdit"]').should('have.text', 'Edit').click();
        cy.get('#contenteditor-dialog-title').should('be.visible').and('contain.text', 'Aardvark wombat');
        cy.get('[data-sel-role="backButton"]').click();
        cy.get('#contenteditor-dialog-title').should('not.exist');
        cy.get('table').should('be.visible');

        // A page has the same three actions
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

    it('shows an eye on the row under the pointer, which opens the side panel in one click and leaves the selection as it was', () => {
        const eyeOf = (rowText: string) => cy.contains('tr', rowText).find('[data-snr-role="open-in-side-panel"]');

        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('wombat{enter}');
        cy.get('table tbody tr').should('have.length', 2);
        movePointerAway();
        // Hidden, each eye keeps its place: the row does not move when it shows
        cy.get('[data-snr-role="open-in-side-panel"]').should('have.length', 2).and('not.be.visible');

        // With the keyboard: the eye of a row not shown can take the focus, and shows with it. Before the
        // first press of the real pointer, after which Chrome gives a focus by script no focus ring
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

        // One click opens the side panel on that item, and selects nothing. The real pointer: the focus that a
        // synthetic click leaves would show the eye on its own
        eyeOf('Aardvark wombat').then(clickWithPointer);
        cy.get('[data-sel-role="side-panel"]').should('be.visible').and('contain.text', 'sort-aardvark');
        // The panel splits the results only: below the search card, which keeps its width, at the right of the
        // results, as high as the part of the screen in view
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
        // Away from the pointer, the eye stays on the row whose item the side panel shows, inside the row
        // that the panel narrows
        movePointerAway();
        eyeOf('Zebra wombat').should('not.be.visible');
        eyeOf('Aardvark wombat').should('be.visible').then($eye => {
            const eye = $eye[0].getBoundingClientRect();
            const row = $eye.closest('tr')[0].getBoundingClientRect();
            expect(eye.top, 'in its row').to.be.at.least(row.top);
            expect(eye.bottom, 'in its row').to.be.at.most(row.bottom);
            expect(eye.right, 'in its row').to.be.at.most(row.right);
        });

        // A selected row stays selected
        cy.contains('tr', 'Zebra wombat').find('input[type=checkbox]').click();
        cy.contains('tr', 'Zebra wombat').then(movePointerOver);
        eyeOf('Zebra wombat').click();
        cy.get('[data-sel-role="side-panel"]').should('contain.text', 'sort-zebra');
        cy.contains('tr', 'Zebra wombat').should('have.attr', 'data-snr-previewed', 'true').find('input[type=checkbox]').should('be.checked');
        cy.contains('tr', 'Aardvark wombat').find('input[type=checkbox]').should('not.be.checked');
        cy.get('[data-sel-role="side-panel-close"]').click();
        cy.get('[data-sel-role="side-panel"]').should('not.exist');

        // Of an item with several rows, only the row whose eye opened the panel is marked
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

    it('empties the term, the results and the selection with the cross of the search field, and keeps the filters', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('[role=search] input[placeholder="Enter text to search for..."]').should('be.visible').type('wombat{enter}');
        cy.get('table tbody tr').should('have.length', 2);
        cy.contains('button', 'Clear Search').should('not.exist');
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').contains('button', 'Content type').click();
        cy.get('[role=dialog][data-filter="contentType"]').within(() => {
            cy.get('input[value="jnt:text"]').check();
            cy.contains('button', 'Close').click();
        });
        cy.get('table tbody tr').should('have.length', 2);
        cy.contains('tr', 'Aardvark wombat').find('input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
        cy.get('[role=search] button[aria-label="Reset"]').click();
        cy.get('input[placeholder="Enter text to search for..."]').should('have.value', '');
        cy.get('table').should('not.exist');
        cy.get('[data-snr-role="replace"]').should('not.exist');
        cy.get('[data-snr-role="selected-count"]').should('not.exist');
        // The filter stays in the bar with its value, and the next search applies it with no row selected
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').should('have.class', 'moonstone-filled');
        cy.get('input[placeholder="Enter text to search for..."]').type('wombat{enter}');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('table tbody input[type=checkbox]:checked').should('not.exist');
    });

    it('shows a match that cannot be replaced with its reason, and does not let its row be selected', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('cafe{enter}');
        cy.contains('tr', 'Le Café du coin').as('row');
        cy.get('@row').should('have.attr', 'data-snr-replaceable', 'false');
        cy.get('@row').contains('only inside markup, with other accents or split by formatting').should('be.visible');
        // The editor cannot tick it: its checkbox takes no click
        cy.get('@row').find('input[type=checkbox]').should('have.css', 'pointer-events', 'none').and('not.be.checked');
        cy.get('[data-snr-role="replace"]').should('be.disabled');
    });

    it('lists the system name and a reference as rows that cannot be selected, which filters and sorting treat as any row', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('agence{enter}');
        cy.get('table tbody tr').should('have.length', 2);
        cy.contains('tr', 'System name').as('systemName');
        cy.get('@systemName').should('have.attr', 'data-snr-replaceable', 'false');
        cy.get('@systemName').contains('system name, which a replacement does not change').should('be.visible');
        cy.get('@systemName').find('mark').should('have.text', 'agence');
        cy.contains('tr', 'j:node').as('reference');
        cy.get('@reference').should('have.attr', 'data-snr-replaceable', 'false');
        cy.get('@reference').contains('reference to an item whose system name or title holds the term').should('be.visible');
        cy.get('@reference').should('contain.text', `${siteKey}/contents/offices/agence-paris`);
        // A click on a row selects it, but not a row the replacement never changes
        cy.get('@reference').contains('td', 'j:node').click();
        cy.get('@systemName').contains('td', 'System name').click();
        cy.get('table tbody input[type=checkbox]:checked').should('not.exist');
        cy.get('[data-snr-role="replace"]').should('be.disabled');
        // Sorted by property, the reference (j:node) comes before the system name (j:nodename)
        cy.contains('table thead th', 'Property').click();
        cy.get('table tbody tr').first().should('contain.text', 'j:node').and('not.contain.text', 'System name');
        // The content type filter keeps the content reference only
        cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').contains('button', 'Content type').click();
        cy.get('[role=dialog][data-filter="contentType"]').within(() => {
            cy.get('input[value="jnt:contentReference"]').check();
            cy.contains('button', 'Close').click();
        });
        cy.get('[data-snr-role="search"]').click();
        cy.get('table tbody tr').should('have.length', 1).and('contain.text', 'j:node');
    });

    it('renders rich text from the repository as text: no handler, link or style survives', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('quokka{enter}');
        cy.contains('tr', 'Quokka').as('row');
        cy.get('@row').find('mark').should('contain.text', 'Quokka');
        cy.get('@row').find('mark').closest('td').find('img, svg, [style], [onerror], [href]').should('not.exist');
        cy.window().its('snrXss').should('be.undefined');
    });
});
