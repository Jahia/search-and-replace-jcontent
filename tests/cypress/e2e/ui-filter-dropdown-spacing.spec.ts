import {deleteUser} from '@jahia/cypress';
import {TestUser, createTestSite, createTestUser, deleteTestSite} from '../support/snr';

// The gaps are read on the drawn checkbox squares, as an editor sees them
describe('Search and replace - the spacing of the filter dropdowns', () => {
    const siteKey = 'snr-ui-dropdown-spacing';
    const admin: TestUser = {username: 'snr-ui-spacing-admin', password: 'snrAdmin1234'};
    const gap = 14;

    before(() => {
        createTestSite(siteKey);
        createTestUser(admin, `/sites/${siteKey}`, ['site-administrator']);
    });

    // A back-office login holds a licence seat until its session expires (60 min): sign out.
    afterEach(() => cy.logout());

    after(() => {
        deleteUser(admin.username);
        deleteTestSite(siteKey);
    });

    const openSelector = (filter: string, label: string) => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get(`[data-snr-role="filter-bar"] [data-filter="${filter}"]`).contains('button', label).click();
        return cy.get(`[role=dialog][data-filter="${filter}"]`).should('be.visible');
    };

    const squaresOf = ($dialog: JQuery<HTMLElement>) => [...$dialog.find('input[type=checkbox]')].map(box => box.getBoundingClientRect());

    const expectItemGaps = ($dialog: JQuery<HTMLElement>, name: string) => {
        const squares = squaresOf($dialog);
        expect(squares.length, `${name}: items`).to.be.at.least(3);
        squares.slice(1, 3).forEach((square, index) => {
            expect(square.top - squares[index].bottom, `${name}: gap between item ${index + 1} and item ${index + 2}`).to.be.closeTo(gap, 0.5);
        });
    };

    it('puts two content types 14 px apart, and the first one 14 px below the search field', () => {
        openSelector('contentType', 'Content type').within(() => {
            cy.get('input[aria-label="Search the content types"]').should('be.visible');
            cy.get('input[type=checkbox]').should('have.length.at.least', 12);
        }).then($dialog => {
            expectItemGaps($dialog, 'Content type');
            const field = $dialog.find('input[aria-label="Search the content types"]').closest('.moonstone-baseInput')[0].getBoundingClientRect();
            expect(squaresOf($dialog)[0].top - field.bottom, 'Content type: gap between the search field and the first item').to.be.closeTo(gap, 0.5);
        });
    });

    it('keeps the gap below the search field once a search narrows the content types', () => {
        openSelector('contentType', 'Content type').within(() => {
            cy.get('input[aria-label="Search the content types"]').type('text');
            cy.get('input[type=checkbox]').should('have.length.at.least', 1);
        }).then($dialog => {
            const field = $dialog.find('input[aria-label="Search the content types"]').closest('.moonstone-baseInput')[0].getBoundingClientRect();
            expect(squaresOf($dialog)[0].top - field.bottom, 'Content type, narrowed: gap between the search field and the first item').to.be.closeTo(gap, 0.5);
        });
    });

    it('puts two publication statuses 14 px apart', () => {
        openSelector('publicationStatus', 'Publication status').within(() => {
            cy.get('input[type=checkbox]').should('have.length', 5);
        }).then($dialog => expectItemGaps($dialog, 'Publication status'));
    });
});
