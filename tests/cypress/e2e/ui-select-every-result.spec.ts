import {deleteUser} from '@jahia/cypress';
import {TestUser, addNodeTree, createTestSite, createTestUser, deleteTestSite, readProperty} from '../support/snr';
import {numbers, operationOf, pagination, resultsBox, search} from '../support/ui';

describe('Search and replace - the selection line says what the selection holds beyond the page, and selects every result', () => {
    const siteKey = 'snr-ui-select-all';
    const contents = `/sites/${siteKey}/contents`;
    const admin: TestUser = {username: 'snr-ui-select-all-admin', password: 'snrAdmin1234'};
    const frenchAdmin: TestUser = {username: 'snr-ui-select-all-fr', password: 'snrAdmin1234'};

    const text = (name: string, en: string) => ({name, primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: en}]});
    const kowariNumbers = Array.from({length: 205}, (_, index) => String(index + 1).padStart(3, '0'));

    before(() => {
        createTestSite(siteKey);
        // "wallaby": 40 rows, 35 can be replaced; the 5 system names of family-b cannot. "hops": 30 rows, all can be replaced.
        addNodeTree(contents, {
            name: 'family-a', type: 'jnt:contentFolder',
            children: numbers(30).map(number => text(`m-${number}`, `Wallaby ${number} hops`))
        });
        addNodeTree(contents, {
            name: 'family-b', type: 'jnt:contentFolder',
            children: ['1', '2', '3', '4', '5'].map(number => text(`wallaby-named-${number}`, `Wallaby named ${number}`))
        });
        // "quoll": the system names only, none can be replaced. The index keeps a name with a digit, such as "quoll-1", as one word.
        addNodeTree(contents, {
            name: 'family-c', type: 'jnt:contentFolder',
            children: ['a', 'b', 'c'].map(letter => text(`quoll-${letter}`, `A marsupial ${letter}`))
        });
        // "kowari": 205 items, past the 200 items of a search
        addNodeTree(contents, {
            name: 'family-d', type: 'jnt:contentFolder',
            children: kowariNumbers.map(number => text(`k-${number}`, `Kowari ${number}`))
        });
        createTestUser(admin, `/sites/${siteKey}`, ['site-administrator']);
        createTestUser(frenchAdmin, `/sites/${siteKey}`, ['site-administrator'], [{name: 'preferredLanguage', value: 'fr'}]);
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
        deleteUser(admin.username);
        deleteUser(frenchAdmin.username);
        deleteTestSite(siteKey);
    });

    const header = () => cy.get('table thead input[type=checkbox]');
    const expectHeader = (state: 'true' | 'false' | 'mixed') => header().should('have.attr', 'aria-checked', state);
    const chip = () => cy.get('[data-snr-role="selected-count"]');
    const line = () => cy.get('[role=status][data-snr-role="selection-line"]');
    const selectEveryResult = () => cy.get('[data-snr-role="select-every-result"]');
    const clearSelection = () => cy.get('[data-snr-role="clear-selection"]');
    const checkedRows = () => cy.get('table tbody input[type=checkbox]:checked');
    const selectableRows = () => cy.get('table tbody tr:not([data-snr-replaceable="false"])');

    const expectNoLine = () => line().should('exist').and('have.text', '');

    // The sentence, then the links the line shows
    const expectLine = (sentence: string, links: {selectAll?: string; clear?: boolean}) => {
        cy.get('[data-snr-role="selection-sentence"]').should('have.text', sentence);
        if (links.selectAll) {
            selectEveryResult().should('be.visible').and('have.text', links.selectAll);
        } else {
            selectEveryResult().should('not.exist');
        }

        clearSelection().should(links.clear ? 'be.visible' : 'not.exist');
    };

    const showRowsPerPage = (count: number) => {
        pagination().find('[data-testid="pagination-dropdown-items-per-page"] [role=listbox]').click();
        cy.contains('.moonstone-menuItem', new RegExp(`^${count}$`)).click();
        pagination().find('[data-testid="pagination-dropdown-items-per-page"] [role=listbox]').should('have.attr', 'aria-label', String(count));
    };

    const nextPage = () => pagination().find('[data-testid="pagination-button-next-page"]').click();
    const previousPage = () => pagination().find('[data-testid="pagination-button-previous-page"]').click();

    // 40 rows, 25 a page: page 1 holds 25 rows that can be replaced, page 2 holds 10 and the 5 system names
    const searchWallabyOnTwoPages = (user: TestUser = admin) => {
        search(user, siteKey, 'wallaby');
        cy.get('table tbody tr').should('have.length', 40);
        showRowsPerPage(25);
        cy.get('table tbody tr').should('have.length', 25);
        selectableRows().should('have.length', 25);
    };

    it('says that the header checkbox selected this page, that the selection holds rows of other pages, and selects every result or clears it', () => {
        searchWallabyOnTwoPages();
        expectNoLine();
        header().should('have.attr', 'aria-label', 'Select this page');
        expectHeader('false');

        header().click();
        chip().should('have.text', '25 selected');
        checkedRows().should('have.length', 25);
        expectHeader('true');
        expectLine('All 25 results on this page are selected.', {selectAll: 'Select the 35 results that can be replaced'});
        line().then($line => {
            const box = $line[0].getBoundingClientRect();
            cy.get('[data-snr-role="replace"]').should($button => expect($button[0].getBoundingClientRect().bottom, 'under the Replace button').to.be.at.most(box.top));
            // The box shows the table, which may be wider and scroll in it
            resultsBox().should($box => {
                const table = $box[0].getBoundingClientRect();
                expect(box.bottom, 'above the table').to.be.at.most(table.top);
                expect(box.width, 'the width of the table').to.be.closeTo(table.width, 1);
            });
        });

        nextPage();
        cy.get('table tbody tr').should('have.length', 15);
        cy.get('table tbody tr[data-snr-replaceable="false"]').should('have.length', 5);
        checkedRows().should('not.exist');
        expectHeader('false');
        chip().should('have.text', '25 selected');
        expectLine('25 results are selected on other pages.', {selectAll: 'Select the 35 results that can be replaced', clear: true});

        selectEveryResult().click();
        chip().should('have.text', '35 selected');
        cy.get('table tbody tr').should('have.length', 15);
        pagination().find('[data-testid="pagination-total-items"]').should('contain.text', '26-40');
        checkedRows().should('have.length', 10);
        // Every row of the page that can be replaced is selected: a tick, though the greyed rows are not
        expectHeader('true');
        expectLine('All 35 results that can be replaced are selected.', {clear: true});

        selectableRows().first().find('input[type=checkbox]').click();
        chip().should('have.text', '34 selected');
        expectHeader('mixed');
        expectLine('34 results are selected, 25 of them on other pages.', {selectAll: 'Select the 35 results that can be replaced', clear: true});
        previousPage();
        expectHeader('true');
        expectLine('34 results are selected, 9 of them on other pages.', {selectAll: 'Select the 35 results that can be replaced', clear: true});

        // A click on the tick clears this page only
        header().click();
        chip().should('have.text', '9 selected');
        expectHeader('false');
        expectLine('9 results are selected on other pages.', {selectAll: 'Select the 35 results that can be replaced', clear: true});

        clearSelection().click();
        chip().should('not.exist');
        expectNoLine();
        expectHeader('false');
        checkedRows().should('not.exist');
        cy.get('[data-snr-role="replace"]').should('be.disabled');
        nextPage();
        checkedRows().should('not.exist');
    });

    it('keeps the selection and its line in step through sorts and page sizes, and drops both at the next search', () => {
        searchWallabyOnTwoPages();
        selectableRows().first().find('input[type=checkbox]').click();
        chip().should('have.text', '1 selected');
        expectHeader('mixed');
        // Some rows of this page and nothing elsewhere: the chip says it
        expectNoLine();

        nextPage();
        expectLine('1 result is selected on another page.', {selectAll: 'Select the 35 results that can be replaced', clear: true});
        selectableRows().first().find('input[type=checkbox]').click();
        expectLine('2 results are selected, 1 of them on another page.', {selectAll: 'Select the 35 results that can be replaced', clear: true});

        cy.contains('table thead th', 'Name').click();
        cy.contains('table thead th', 'Name').should('have.attr', 'aria-sort', 'descending');
        chip().should('have.text', '2 selected');
        checkedRows().should('have.length', 1);
        expectLine('2 results are selected, 1 of them on another page.', {selectAll: 'Select the 35 results that can be replaced', clear: true});

        // Every result on one page: nothing is hidden, no line
        showRowsPerPage(50);
        cy.get('table tbody tr').should('have.length', 40);
        chip().should('have.text', '2 selected');
        expectNoLine();
        showRowsPerPage(25);
        expectLine('2 results are selected, 1 of them on another page.', {selectAll: 'Select the 35 results that can be replaced', clear: true});

        cy.get('[data-snr-role="search"]').click();
        chip().should('not.exist');
        expectNoLine();
        checkedRows().should('not.exist');
    });

    it('drops "that can be replaced" when every result can be replaced, and shows no line while every result fits on one page', () => {
        search(admin, siteKey, 'hops');
        cy.get('table tbody tr').should('have.length', 30);
        header().click();
        chip().should('have.text', '30 selected');
        expectNoLine();

        showRowsPerPage(25);
        expectLine('All 30 results are selected.', {clear: true});
        clearSelection().click();
        chip().should('not.exist');
        header().click();
        expectLine('All 25 results on this page are selected.', {selectAll: 'Select all 30 results'});
        selectEveryResult().click();
        chip().should('have.text', '30 selected');
        expectLine('All 30 results are selected.', {clear: true});
    });

    it('disables the header checkbox of a page with no row to replace', () => {
        search(admin, siteKey, 'quoll');
        cy.get('table tbody tr[data-snr-replaceable="false"]').should('have.length', 3);
        header().should('be.disabled').and('have.attr', 'aria-checked', 'false');
        chip().should('not.exist');
    });

    it('names the items on the Replace button once a preview is shown, and keeps the selection and its line on Cancel', () => {
        searchWallabyOnTwoPages();
        header().click();
        selectEveryResult().click();
        chip().should('have.text', '35 selected');
        cy.get('[data-snr-role="replace"]').click();
        cy.get('[role=dialog] [data-snr-role="replace-terms"] h3').should('have.text', 'Replace in 35 properties');
        cy.get('[data-snr-role="run-replace"]').should('be.disabled').and('have.text', 'Replace');
        cy.get('input[placeholder="Enter replacement text..."]').type('Numbat');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[data-snr-role="preview-summary"]').should('have.text', '35 occurrences in 35 properties in 35 content items');
        cy.get('[data-snr-role="run-replace"]').should('be.enabled').and('have.text', 'Replace in 35 items');
        cy.get('input[placeholder="Enter replacement text..."]').type('s');
        cy.get('[data-snr-role="preview-outdated"]').should('be.visible');
        cy.get('[data-snr-role="run-replace"]').should('be.disabled').and('have.text', 'Replace');
        cy.get('[data-snr-role="cancel-replace"]').click();
        cy.get('[role=dialog]').should('not.exist');
        chip().should('have.text', '35 selected');
        expectLine('All 35 results that can be replaced are selected.', {clear: true});

        clearSelection().click();
        selectableRows().first().find('input[type=checkbox]').click();
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type('Numbat');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[data-snr-role="run-replace"]').should('be.enabled').and('have.text', 'Replace in 1 item');
        cy.get('[data-snr-role="cancel-replace"]').click();
        readProperty(`${contents}/family-a/m-01`, 'text', 'en').its('value').should('eq', 'Wallaby 01 hops');
    });

    it('says the selection in French', () => {
        cy.login(frenchAdmin.username, frenchAdmin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Entrez le texte à rechercher..."]').should('be.visible').type('wallaby{enter}');
        cy.get('table tbody tr').should('have.length', 40);
        showRowsPerPage(25);
        header().should('have.attr', 'aria-label', 'Sélectionner cette page').click();
        expectLine('Les 25 résultats de cette page sont sélectionnés.', {selectAll: 'Sélectionner les 35 résultats remplaçables'});
        nextPage();
        expectLine('25 résultats sont sélectionnés sur d\'autres pages.', {selectAll: 'Sélectionner les 35 résultats remplaçables', clear: true});
        clearSelection().should('have.text', 'Vider la sélection');
        selectableRows().first().find('input[type=checkbox]').click();
        expectLine('26 résultats sont sélectionnés, dont 25 sur d\'autres pages.', {selectAll: 'Sélectionner les 35 résultats remplaçables', clear: true});
        selectEveryResult().click();
        expectLine('Les 35 résultats remplaçables sont sélectionnés.', {clear: true});
        cy.get('[data-snr-role="replace"]').click();
        cy.get('#snr-replacement-term').type('Numbat');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[data-snr-role="run-replace"]').should('be.enabled').and('have.text', 'Remplacer dans 35 contenus');
        cy.get('[data-snr-role="cancel-replace"]').click();
    });

    it('selects every result of a search cut at 200 items, and replaces them in one request', () => {
        search(admin, siteKey, 'kowari');
        cy.get('h2#snr-results-heading').should('have.text', '200 results: texts with the whole word "kowari"');
        cy.contains('.moonstone-chip', 'Only the matches of the first 200 items are shown').should('be.visible');
        header().click();
        chip().should('have.text', '100 selected');
        // The warning sits under the header line, so the badge stays right after the count
        cy.contains('.moonstone-chip', 'Only the matches of the first 200 items are shown').should($warning => {
            const warning = $warning[0].getBoundingClientRect();
            const replace = Cypress.$('[data-snr-role="replace"]')[0].getBoundingClientRect();
            const heading = Cypress.$('#snr-results-heading')[0].getBoundingClientRect();
            expect(warning.top >= Math.max(replace.bottom, heading.bottom), 'the warning under the header line').to.eq(true);
        });
        expectLine('All 100 results on this page are selected.', {selectAll: 'Select all 200 results'});
        selectEveryResult().click();
        chip().should('have.text', '200 selected');
        expectLine('All 200 results are selected.', {clear: true});

        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type('Numbat');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[data-snr-role="run-replace"]').should('be.enabled').and('have.text', 'Replace in 200 items').click();
        cy.wait('@replace').its('request.body').then(body => {
            const sent = operationOf(body, 'ReplaceInNodesMutation')?.variables?.properties || [];
            expect(new Set(sent.map(property => property.nodeUuid)).size, 'the items sent in one request').to.eq(200);
        });
        cy.contains('Replace completed successfully!').should('be.visible');
        cy.contains('.moonstone-chip', '200 Successful').should('be.visible');
        cy.contains('[role=dialog] button', 'Close').click();

        // The search runs again: the 5 items past the cap are left
        cy.get('h2#snr-results-heading').should('have.text', '5 results: texts with the whole word "kowari"');
        chip().should('not.exist');
        expectNoLine();
    });
});
