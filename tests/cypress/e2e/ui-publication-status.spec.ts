import {deleteUser, publishAndWaitJobEnding} from '@jahia/cypress';
import {TestUser, addNodeTree, asRoot, createTestSite, createTestUser, deleteTestSite, gqlOk} from '../support/snr';
import {waitForPublications} from '../support/snapshot';
import {search} from '../support/ui';

describe('Search and replace - the publication status filter', () => {
    const siteKey = 'snr-ui-publication';
    const folder = `/sites/${siteKey}/contents/statuses`;
    const admin: TestUser = {username: 'snr-ui-publication-admin', password: 'snrAdmin1234'};

    const text = (name: string, en: string, fr?: string) => ({
        name, primaryNodeType: 'jnt:text',
        properties: [{name: 'text', language: 'en', value: en}, ...(fr ? [{name: 'text', language: 'fr', value: fr}] : [])]
    });

    // One item per status in English. "modified" changes in English only, so it stays published in French.
    before(() => {
        createTestSite(siteKey);
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'statuses', type: 'jnt:contentFolder',
            children: [
                text('published', 'Quokka published', 'Quokka publié'),
                text('modified', 'Quokka modified', 'Quokka modifié'),
                text('unpublished', 'Quokka unpublished', 'Quokka dépublié'),
                text('deleted', 'Quokka marked for deletion', 'Quokka marqué pour suppression')
            ]
        });
        publishAndWaitJobEnding(`/sites/${siteKey}`, ['en', 'fr']);
        waitForPublications();
        addNodeTree(folder, {name: 'never', type: 'jnt:text', props: [
            {name: 'text', language: 'en', value: 'Quokka never published'}, {name: 'text', language: 'fr', value: 'Quokka jamais publié'}
        ]});
        addNodeTree(folder, {name: 'never-deleted', type: 'jnt:text', props: [{name: 'text', language: 'en', value: 'Quokka never published, then marked for deletion'}]});
        gqlOk(asRoot(), `mutation Statuses { jcr {
            u: mutateNode(pathOrId: "${folder}/unpublished") { unpublish(languages: ["en", "fr"]) }
            d: mutateNode(pathOrId: "${folder}/deleted") { markForDeletion(comment: "snr") }
            n: mutateNode(pathOrId: "${folder}/never-deleted") { markForDeletion(comment: "snr") }
            m: mutateNode(pathOrId: "${folder}/modified") { mutateProperty(name: "text") { setValue(language: "en", value: "Quokka modified again") } }
        } }`);
        waitForPublications();
        createTestUser(admin, `/sites/${siteKey}`, ['site-administrator']);
    });

    // A back-office login holds a licence seat until its session expires (60 min): sign out.
    afterEach(() => cy.logout());

    after(() => {
        deleteUser(admin.username);
        deleteTestSite(siteKey);
    });

    const statusChip = () => cy.get('[data-snr-role="filter-bar"] [data-filter="publicationStatus"]');

    // Each click ticks or unticks a status
    const tickStatuses = (...statuses: string[]) => {
        statusChip().contains('button', 'Publication status').click();
        cy.get('[role=dialog][data-filter="publicationStatus"]').within(() => {
            statuses.forEach(status => cy.get(`input[value="${status}"]`).click());
            cy.contains('button', 'Close').click();
        });
    };

    const expectRows = (...texts: string[]) => {
        cy.get('table tbody tr').should('have.length', texts.length);
        texts.forEach(value => cy.contains('table tbody tr', value).should('be.visible'));
    };

    it('shows the filter by default with the five statuses, and keeps the items of the ticked statuses at the next search', () => {
        search(admin, siteKey, 'quokka');
        cy.get('table tbody tr').should('have.length', 6);
        statusChip().should('have.class', 'moonstone-empty').and('have.text', 'Publication status');
        statusChip().contains('button', 'Publication status').click();
        cy.get('[role=dialog][data-filter="publicationStatus"]').within(() => {
            cy.get('input[type=checkbox]').then($boxes => {
                expect([...$boxes].map(box => (box as HTMLInputElement).value))
                    .to.deep.equal(['NEVER_PUBLISHED', 'UNPUBLISHED', 'MARKED_FOR_DELETION', 'PUBLISHED', 'MODIFIED']);
            });
            ['Never published', 'Unpublished', 'Marked for deletion', 'Published', 'Modified'].forEach(label => cy.contains(label).should('be.visible'));
            cy.contains('The status of each item in the language of the search, as jContent shows it.').should('be.visible');
            cy.get('input[value="MODIFIED"]').click();
            cy.contains('button', 'Close').click();
        });
        statusChip().should('not.have.class', 'moonstone-empty').and('contain.text', 'Modified');
        cy.get('[data-snr-role="search-pending"]').should('have.text', 'Click Search to apply the changes');
        cy.get('table tbody tr').should('have.length', 6);
        cy.get('[data-snr-role="search"]').click();
        expectRows('Quokka modified again');
        tickStatuses('NEVER_PUBLISHED');
        statusChip().should('contain.text', 'Never published or Modified');
        cy.get('[data-snr-role="search"]').click();
        expectRows('Quokka never published', 'Quokka modified again');
        cy.get('[data-snr-role="filter-bar"] [data-filter="publicationStatus"] button[aria-label="Clear the Publication status filter"]').click();
        tickStatuses('UNPUBLISHED');
        cy.get('[data-snr-role="search"]').click();
        expectRows('Quokka unpublished');
        tickStatuses('UNPUBLISHED', 'PUBLISHED');
        statusChip().should('contain.text', 'Published').and('not.contain.text', 'Unpublished');
        cy.get('[data-snr-role="search"]').click();
        expectRows('Quokka published');
    });

    it('keeps an item marked for deletion under Marked for deletion, whether it was published or not', () => {
        search(admin, siteKey, 'quokka');
        tickStatuses('MARKED_FOR_DELETION');
        cy.get('[data-snr-role="search"]').click();
        expectRows('Quokka marked for deletion', 'Quokka never published, then marked for deletion');
        tickStatuses('MARKED_FOR_DELETION', 'NEVER_PUBLISHED');
        cy.get('[data-snr-role="search"]').click();
        expectRows('Quokka never published');
    });

    it('reads the status in the language of the search', () => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/fr/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type('quokka');
        tickStatuses('MODIFIED');
        cy.get('[data-snr-role="search"]').click();
        cy.contains('No Matches Found').should('be.visible');
        tickStatuses('MODIFIED', 'PUBLISHED');
        cy.get('[data-snr-role="search"]').click();
        expectRows('Quokka publié', 'Quokka modifié');
    });
});
