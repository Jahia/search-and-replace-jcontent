import {deleteUser} from '@jahia/cypress';
import {TestUser, addNodeTree, createTestSite, createTestUser, deleteTestSite} from '../support/snr';
import {clickWithPointer, movePointerAway} from '../support/pointer';
import {columnChooser, columnItem, numbers, pagination, search} from '../support/ui';

describe('Search and replace - the header line of the results holds the count, the selection badge and a big Replace button', () => {
    const siteKey = 'snr-ui-results-header';
    const contents = `/sites/${siteKey}/contents`;
    const admin: TestUser = {username: 'snr-ui-results-header-admin', password: 'snrAdmin1234'};
    const frenchAdmin: TestUser = {username: 'snr-ui-results-header-fr', password: 'snrAdmin1234'};
    const text = (name: string, en: string) => ({name, primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: en}]});

    before(() => {
        createTestSite(siteKey);
        // "wallaby": 40 rows, 35 can be replaced; the 5 system names of family-b cannot
        addNodeTree(contents, {
            name: 'family-a', type: 'jnt:contentFolder',
            children: numbers(30).map(number => text(`m-${number}`, `Wallaby ${number} hops`))
        });
        addNodeTree(contents, {
            name: 'family-b', type: 'jnt:contentFolder',
            children: ['1', '2', '3', '4', '5'].map(number => text(`wallaby-named-${number}`, `Wallaby named ${number}`))
        });
        createTestUser(admin, `/sites/${siteKey}`, ['site-administrator']);
        createTestUser(frenchAdmin, `/sites/${siteKey}`, ['site-administrator'], [{name: 'preferredLanguage', value: 'fr'}]);
    });

    // A back-office login holds a licence seat until its session expires (60 min): sign out.
    afterEach(() => cy.logout());

    after(() => {
        deleteUser(admin.username);
        deleteUser(frenchAdmin.username);
        deleteTestSite(siteKey);
    });

    const badge = () => cy.get('[data-snr-role="selected-count"]');
    const selectableRows = () => cy.get('table tbody tr:not([data-snr-replaceable="false"])');

    // 25 rows a page: the header checkbox selects page 1, then one row of page 2
    const selectOnTwoPages = (badgeText: string) => {
        cy.get('table tbody tr').should('have.length', 40);
        pagination().find('[data-testid="pagination-dropdown-items-per-page"] [role=listbox]').click();
        cy.contains('.moonstone-menuItem', /^25$/).click();
        cy.get('table tbody tr').should('have.length', 25);
        cy.get('table thead input[type=checkbox]').click();
        pagination().find('[data-testid="pagination-button-next-page"]').click();
        cy.get('table tbody tr').should('have.length', 15);
        selectableRows().first().find('input[type=checkbox]').click();
        badge().should('have.text', badgeText);
    };

    const searchInFrench = () => {
        cy.login(frenchAdmin.username, frenchAdmin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Entrez le texte à rechercher..."]').should('be.visible').type('wallaby{enter}');
    };

    const openSidePanel = () => {
        cy.get('table tbody tr').first().find('[data-snr-role="open-in-side-panel"]').then(clickWithPointer);
        cy.get('[data-sel-role="side-panel"]').should('be.visible');
        movePointerAway();
    };

    type Box = {left: number; right: number; top: number; bottom: number};
    const middleOf = (box: Box) => (box.top + box.bottom) / 2;
    const isOnLineOf = (box: Box, line: Box) => Math.abs(middleOf(box) - middleOf(line)) <= 4;

    // Where the parts of the header sit, read from the results card: the heading, the last line of its text, the badge, the
    // buttons, and the edges of the card's content, which the box of the table fills
    const headerOf = ($card: JQuery<HTMLElement>) => {
        const rectOf = (selector: string) => $card.find(selector)[0]?.getBoundingClientRect();
        const heading = $card.find('#snr-results-heading')[0];
        const headingLines = heading.getClientRects();
        const content = $card.find('[data-snr-role="results-scroll-box"]')[0].getBoundingClientRect();
        const replace = $card.find('[data-snr-role="replace"]')[0];
        return {
            heading: heading.getBoundingClientRect(),
            headingLines: headingLines.length,
            lastLine: headingLines[headingLines.length - 1],
            badge: rectOf('[data-snr-role="selected-count"]'),
            columns: rectOf('[data-snr-role="column-chooser"]'),
            replace: replace.getBoundingClientRect(),
            replaceSize: {big: replace.classList.contains('moonstone-button_big'), height: Math.round(replace.getBoundingClientRect().height)},
            content
        };
    };

    const card = () => cy.get('#snr-results-heading').closest('section');
    const BIG = {big: true, height: 32};

    // One line: the heading, the badge right after it, then Columns and a big Replace at the right end of the card
    const expectOneLine = (label: string) => card().should($card => {
        const header = headerOf($card);
        const {lastLine, badge, columns, replace, content} = header;
        expect({
            headingLines: header.headingLines,
            badgeRightAfterTheCount: badge ? badge.left - lastLine.right >= 8 && badge.left - lastLine.right <= 16 : 'no badge',
            badgeOnTheLine: badge ? isOnLineOf(badge, lastLine) : 'no badge',
            columnsOnTheLine: isOnLineOf(columns, lastLine),
            replaceOnTheLine: isOnLineOf(replace, lastLine),
            columnsLeftOfReplace: columns.right <= replace.left,
            replaceAtTheRightEnd: Math.abs(replace.right - content.right) <= 1,
            replaceSize: header.replaceSize
        }, label).to.deep.eq({
            headingLines: 1,
            badgeRightAfterTheCount: badge ? true : 'no badge',
            badgeOnTheLine: badge ? true : 'no badge',
            columnsOnTheLine: true,
            replaceOnTheLine: true,
            columnsLeftOfReplace: true,
            replaceAtTheRightEnd: true,
            replaceSize: BIG
        });
    });

    // No room for one line: the heading and its badge first, then the buttons at the right end of the next line, inside the card.
    // The badge follows the last word of the heading, or starts the next line at the left edge of the card.
    const expectWrapped = (label: string) => card().should($card => {
        const header = headerOf($card);
        const {lastLine, badge, columns, replace, content} = header;
        const badgeFollows = badge.left - lastLine.right >= 8 && badge.left - lastLine.right <= 16 && isOnLineOf(badge, lastLine);
        const badgeStartsALine = Math.abs(badge.left - content.left) <= 1 && middleOf(badge) > lastLine.bottom;
        expect({
            badgeAfterTheHeading: badgeFollows || badgeStartsALine,
            buttonsUnderTheTitle: Math.min(columns.top, replace.top) >= Math.max(header.heading.bottom, badge.bottom),
            buttonsInsideTheCard: Math.min(columns.left, replace.left) >= content.left && Math.max(columns.right, replace.right) <= content.right + 1,
            replaceAtTheRightEnd: Math.abs(replace.right - content.right) <= 1,
            replaceLast: replace.top > columns.top || (isOnLineOf(replace, columns) && columns.right <= replace.left),
            replaceSize: header.replaceSize
        }, label).to.deep.eq({
            badgeAfterTheHeading: true,
            buttonsUnderTheTitle: true,
            buttonsInsideTheCard: true,
            replaceAtTheRightEnd: true,
            replaceLast: true,
            replaceSize: BIG
        });
    });

    it('puts the count, the badge right after it, and a big Replace button at the right end of one line, at 1280 and 1600 px', () => {
        cy.viewport(1600, 900);
        search(admin, siteKey, 'wallaby');
        badge().should('not.exist');
        expectOneLine('1600 px, nothing selected');
        cy.get('[data-snr-role="replace"]').should('be.disabled').and('have.text', 'Replace with…');

        selectOnTwoPages('26 selected');
        [1600, 1280].forEach(windowWidth => {
            cy.viewport(windowWidth, 900);
            expectOneLine(`${windowWidth} px, side panel closed`);
        });

        // The selection line keeps its place, under the header line and above the table
        cy.get('[data-snr-role="selection-line"]').should($line => {
            const line = $line[0].getBoundingClientRect();
            const replace = Cypress.$('[data-snr-role="replace"]')[0].getBoundingClientRect();
            const table = Cypress.$('[data-snr-role="results-scroll-box"]')[0].getBoundingClientRect();
            expect({underTheHeader: line.top >= replace.bottom, aboveTheTable: line.bottom <= table.top}).to.deep.eq({underTheHeader: true, aboveTheTable: true});
        });
        cy.get('[data-snr-role="replace"]').should('be.enabled').click();
        cy.get('[role=dialog] [data-snr-role="replace-terms"] h3').should('have.text', 'Replace in 26 properties');
        cy.get('[data-snr-role="cancel-replace"]').click();
        badge().should('have.text', '26 selected');
    });

    it('wraps the buttons to the right end of the next line, inside the card, at 880 px and beside the side panel', () => {
        cy.viewport(880, 900);
        search(admin, siteKey, 'wallaby');
        selectOnTwoPages('26 selected');
        expectWrapped('880 px, side panel closed');

        cy.viewport(1600, 900);
        openSidePanel();
        [1600, 1280, 880].forEach(windowWidth => {
            cy.viewport(windowWidth, 900);
            expectWrapped(`${windowWidth} px, side panel open`);
        });

        // The Columns button still opens its menu, in the window, and hides a column
        columnChooser().click();
        cy.get('[data-snr-role="column-menu"]').should('be.visible').and($menu => {
            const menu = $menu[0].getBoundingClientRect();
            expect(menu.left >= 0 && menu.right <= 880, 'the menu inside the window').to.eq(true);
        });
        columnItem('Property').click();
        cy.get('table thead th').should('not.contain.text', 'Property');
        columnItem('Property').click();
        cy.get('table thead th').should('contain.text', 'Property');
        cy.focused().type('{esc}');
        cy.get('[data-snr-role="column-menu"]').should('not.exist');
        badge().should('have.text', '26 selected');
    });

    it('holds the same line in French, and wraps it in French beside the side panel', () => {
        cy.viewport(1280, 900);
        searchInFrench();
        selectOnTwoPages('26 sélectionnés');
        cy.get('[data-snr-role="replace"]').should('have.text', 'Remplacer par…');
        expectOneLine('1280 px in French, side panel closed');

        openSidePanel();
        cy.viewport(880, 900);
        expectWrapped('880 px in French, side panel open');
    });
});
