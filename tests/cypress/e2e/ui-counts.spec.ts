import {deleteUser} from '@jahia/cypress';
import {TestUser, addNodeTree, asRoot, createTestSite, createTestUser, deleteTestSite, gql, gqlOk} from '../support/snr';
import {operationOf, pagination, search} from '../support/ui';
import {publishAll} from '../support/snapshot';

/**
 * Every count the editor reads before and after a replacement, each in its own unit, checked against what the
 * replacement writes. A row is one property of one item, so the rows and the items differ as soon as an item has
 * several matching properties.
 */
describe('Search and replace - every count the editor reads agrees with what the replacement writes', () => {
    const siteKey = 'snr-ui-counts';
    const sitePath = `/sites/${siteKey}`;
    const contents = `${sitePath}/contents`;
    const admin: TestUser = {username: 'snr-ui-counts-admin', password: 'snrAdmin1234'};

    // 105 items with a title and a body that hold "bilby": 210 rows on more than two pages. The body of the first 10 holds it twice.
    const pairNumbers = Array.from({length: 105}, (_, index) => String(index + 1).padStart(3, '0'));
    const twiceInBody = (number: string) => Number(number) <= 10;
    const titleOf = (term: string, number: string) => `${term} title ${number}`;
    const bodyOf = (term: string, number: string) => (twiceInBody(number)
        ? `<p>${term} nest ${number}, a ${term.toLowerCase()} burrow</p>`
        : `<p>${term} nest ${number}</p>`);
    // Their names sort after the titles: the rows that cannot be replaced sit on the last page
    const namedLetters = ['a', 'b', 'c'];
    const namedText = (term: string, letter: string) => `Named ${term.toLowerCase()} ${letter}`;
    const lockedText = 'Locked bilby';

    const caseItems = {plain: 'The Deathless king', rich: '<p>Deathless <strong>DEATHLESS</strong> deeds</p>', done: 'the deathless one'};

    const VALUES = `query Values($path: String!, $workspace: Workspace!) {
        jcr(workspace: $workspace) { nodeByPath(path: $path) {
            descendants(typesFilter: {types: ["jnt:contentFolder"], multi: NONE}) {
                nodes { name properties(names: ["jcr:title", "body", "text"], language: "en") { name value } }
            }
        } }
    }`;

    /** The text values of the items of a folder, by item name and property, in a workspace. */
    const valuesOf = (folder: string, workspace: 'EDIT' | 'LIVE'): Cypress.Chainable<Record<string, string>> =>
        gqlOk(asRoot(), VALUES, {path: `${contents}/${folder}`, workspace}).then(data => {
            const values: Record<string, string> = {};
            data.jcr.nodeByPath.descendants.nodes.forEach((node: {name: string; properties: Array<{name: string; value: string}>}) =>
                node.properties.forEach(property => {
                    values[`${node.name} ${property.name}`] = property.value;
                }));
            return values;
        });

    const countValues = (term: string, lockedValue: string): Record<string, string> => {
        const values: Record<string, string> = {};
        pairNumbers.forEach(number => {
            values[`item-${number} jcr:title`] = titleOf(term, number);
            values[`item-${number} body`] = bodyOf(term, number);
        });
        namedLetters.forEach(letter => {
            values[`zz-bilby-${letter} text`] = namedText(term, letter);
        });
        values['zz-locked text'] = lockedValue;
        return values;
    };

    before(() => {
        createTestSite(siteKey);
        addNodeTree(contents, {
            name: 'counts', type: 'jnt:contentFolder',
            children: [
                ...pairNumbers.map(number => ({
                    name: `item-${number}`, primaryNodeType: 'jnt:mainContent',
                    properties: [{name: 'jcr:title', language: 'en', value: titleOf('Bilby', number)}, {name: 'body', language: 'en', value: bodyOf('Bilby', number)}]
                })),
                // A row for the system name, which cannot be replaced, and a row for the text
                ...namedLetters.map(letter => ({
                    name: `zz-bilby-${letter}`, primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: namedText('Bilby', letter)}]
                })),
                {name: 'zz-locked', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: lockedText}]}
            ]
        });
        addNodeTree(contents, {
            name: 'case', type: 'jnt:contentFolder',
            children: [
                {name: 'case-plain', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: caseItems.plain}]},
                {name: 'case-rich', primaryNodeType: 'jnt:bigText', properties: [{name: 'text', language: 'en', value: caseItems.rich}]},
                {name: 'case-done', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: caseItems.done}]}
            ]
        });
        createTestUser(admin, sitePath, ['site-administrator']);
        publishAll(sitePath, [contents]);
        // Root holds the lock: the admin cannot replace the item
        gqlOk(asRoot(), 'mutation Lock($path: String!) { jcr { mutateNode(pathOrId: $path) { lock } } }', {path: `${contents}/counts/zz-locked`});
    });

    beforeEach(() => {
        cy.intercept('POST', '**/modules/graphql', req => {
            if (operationOf(req.body, 'ReplaceInNodesMutation')) {
                req.alias = 'replace';
            }
        });
    });

    // A back-office login holds a licence seat until its session expires (60 min): sign out.
    afterEach(() => cy.logout());

    after(() => {
        gql(asRoot(), 'mutation Clear($path: String!) { jcr { mutateNode(pathOrId: $path) { clearAllLocks } } }', {path: `${contents}/counts/zz-locked`});
        deleteUser(admin.username);
        deleteTestSite(siteKey);
    });

    const heading = () => cy.get('h2#snr-results-heading');
    const chip = () => cy.get('[data-snr-role="selected-count"]');
    const sentence = () => cy.get('[data-snr-role="selection-sentence"]');
    const pagingLine = () => pagination().find('[data-testid="pagination-total-items"]');
    const nextPage = () => pagination().find('[data-testid="pagination-button-next-page"]').click();
    const resultChips = () => cy.get('[role=dialog] .moonstone-chip').then($chips => [...$chips].map(chip => chip.textContent));

    it('counts rows, properties, items and occurrences each in its own unit, from the selection of every page to the values written', () => {
        search(admin, siteKey, 'bilby');
        heading().should('have.text', '217 results: texts with the whole word "bilby"');
        cy.get('table tbody tr').should('have.length', 100);
        pagingLine().should('contain.text', '1-100').and('contain.text', '217');
        cy.get('table tbody tr[data-snr-replaceable="false"]').should('not.exist');

        cy.get('table thead input[type=checkbox]').click();
        chip().should('have.text', '100 selected');
        sentence().should('have.text', 'All 100 results on this page are selected.');
        cy.get('[data-snr-role="select-every-result"]').should('have.text', 'Select the 213 results that can be replaced').click();
        chip().should('have.text', '213 selected');
        sentence().should('have.text', 'All 213 results that can be replaced are selected.');

        // The last page: the system names and the locked item cannot be replaced, the other rows are selected
        nextPage();
        nextPage();
        pagingLine().should('contain.text', '201-217');
        cy.get('table tbody tr').should('have.length', 17);
        cy.get('table tbody tr[data-snr-replaceable="false"]').should('have.length', 4);
        cy.get('table tbody input[type=checkbox]:checked').should('have.length', 13);
        cy.contains('table tbody tr', lockedText).should('have.attr', 'data-snr-replaceable', 'false');
        chip().should('have.text', '213 selected');

        cy.get('[data-snr-role="replace"]').click();
        cy.get('[role=dialog] [data-snr-role="replace-terms"] h3').should('have.text', 'Replace in 213 properties');
        cy.get('input[placeholder="Enter replacement text..."]').type('numbat');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[data-snr-role="preview-summary"]').should('have.text', '223 occurrences in 213 properties in 108 content items');
        // The count is in the summary, the pager and the Replace button: no sentence repeats it
        cy.get('[data-snr-role="replace-preview"]').should('not.contain.text', 'on every page');
        cy.get('[role=dialog]').contains('1-20 of 108').should('be.visible');
        cy.get('[role=dialog] [data-snr-role="preview-item"]').should('have.length', 20);
        cy.contains('[role=dialog] [data-snr-role="preview-item"]', '/counts/item-001')
            .find('button[aria-expanded] > :last-child').should('have.text', '3 occurrences in 2 properties');
        cy.get('[data-snr-role="run-replace"]').should('be.enabled').and('have.text', 'Replace in 108 items').click();

        cy.wait('@replace').its('request.body').then(body => {
            const sent = operationOf(body, 'ReplaceInNodesMutation')?.variables?.properties || [];
            expect(sent, 'the properties sent').to.have.length(213);
            expect(new Set(sent.map(property => property.nodeUuid)).size, 'the items sent').to.eq(108);
        });
        cy.get('[role=dialog]').contains('Replace completed successfully!').should('be.visible');
        resultChips().should('deep.eq', ['108 Successful', '213 Properties Updated']);

        // "Strictly apply case", the default: the replacement as typed on every hit
        valuesOf('counts', 'EDIT').should('deep.eq', countValues('numbat', lockedText));
        // The live workspace waits for a publication
        valuesOf('counts', 'LIVE').should('deep.eq', countValues('Bilby', lockedText));

        cy.get('[role=dialog]').contains('button', 'Close').click();
        cy.get('[role=dialog]').should('not.exist');
        // The search runs again: the system names and the locked item are left
        heading().should('have.text', '4 results: texts with the whole word "bilby"');
        chip().should('not.exist');
    });

    it('writes a replacement that only changes the case as typed, in plain and rich text, and counts the selected row it leaves unchanged', () => {
        search(admin, siteKey, 'Deathless');
        heading().should('have.text', '3 results: texts with the whole word "Deathless"');
        cy.get('table thead input[type=checkbox]').click();
        chip().should('have.text', '3 selected');

        cy.get('[data-snr-role="replace"]').click();
        cy.get('[role=dialog] [data-snr-role="replace-terms"] h3').should('have.text', 'Replace in 3 properties');
        cy.get('input[placeholder="Enter replacement text..."]').type('deathless');
        cy.get('[data-snr-role="preview"]').click();
        // The row already in lower case changes nothing: the totals and the button skip it
        cy.get('[data-snr-role="preview-summary"]').should('have.text', '3 occurrences in 2 properties in 2 content items');
        cy.get('[data-snr-role="run-replace"]').should('be.enabled').and('have.text', 'Replace in 2 items').click();

        cy.wait('@replace').its('request.body').then(body => {
            const sent = operationOf(body, 'ReplaceInNodesMutation')?.variables?.properties || [];
            expect(sent, 'every selected row is sent').to.have.length(3);
        });
        cy.get('[role=dialog]').contains('Replace completed successfully!').should('be.visible');
        resultChips().should('deep.eq', ['2 Successful', '2 Properties Updated', '1 Unchanged']);
        valuesOf('case', 'EDIT').should('deep.eq', {
            'case-plain text': 'The deathless king',
            'case-rich text': '<p>deathless <strong>deathless</strong> deeds</p>',
            'case-done text': caseItems.done
        });
    });
});
