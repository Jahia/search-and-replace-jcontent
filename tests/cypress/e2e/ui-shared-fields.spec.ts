import {deleteUser, grantRoles} from '@jahia/cypress';
import {TestUser, addNodeTree, createTestSite, createTestUser, deleteTestSite, readProperty} from '../support/snr';
import {ALL_KINDS_TYPE, installTestDefinitions, uninstallTestDefinitions} from '../support/testDefinitions';
import {search} from '../support/ui';

describe('Search and replace - the preview marks the fields that every language shares', () => {
    const siteKey = 'snr-ui-shared';
    const oneLanguageSiteKey = 'snr-ui-shared-en';
    const kindsPath = (key: string) => `/sites/${key}/contents/wombat-kinds`;
    const textPath = `/sites/${siteKey}/contents/wombat-text`;
    const admin: TestUser = {username: 'snr-ui-shared-admin', password: 'snrAdmin1234'};

    // smallText is translated, areaText is not
    const addKinds = (key: string) => addNodeTree(`/sites/${key}/contents`, {
        name: 'wombat-kinds', type: ALL_KINDS_TYPE,
        props: [
            {name: 'smallText', language: 'en', value: 'Wombat small'},
            {name: 'smallText', language: 'fr', value: 'Wombat petit'},
            {name: 'areaText', value: 'The wombat digs'}
        ]
    });

    before(() => {
        installTestDefinitions();
        createTestSite(siteKey);
        createTestSite(oneLanguageSiteKey, 'en');
        addKinds(siteKey);
        addKinds(oneLanguageSiteKey);
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'wombat-text', type: 'jnt:text',
            props: [{name: 'text', language: 'en', value: 'Wombat text'}, {name: 'text', language: 'fr', value: 'Wombat texte'}]
        });
        createTestUser(admin, `/sites/${siteKey}`, ['site-administrator']);
        grantRoles(`/sites/${oneLanguageSiteKey}`, ['site-administrator'], admin.username, 'USER');
    });

    // A back-office login holds a licence seat until its session expires (60 min): sign out.
    afterEach(() => cy.logout());

    after(() => {
        deleteUser(admin.username);
        deleteTestSite(siteKey);
        deleteTestSite(oneLanguageSiteKey);
        uninstallTestDefinitions();
    });

    // The rows include the system name of each item, which cannot be selected
    const previewEveryRow = (key: string, rows: number) => {
        search(admin, key, 'wombat');
        cy.get('table tbody tr').should('have.length', rows);
        cy.get('table thead input[type=checkbox]').click();
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type('Koala');
        cy.get('[data-snr-role="preview"]').click();
    };

    const previewItem = (path: string) => cy.contains('[role=dialog] [data-snr-role="preview-item"]', path);

    it('marks a field that every language shares on the field and on its folded item, and the replacement changes it in every language', () => {
        previewEveryRow(siteKey, 5);
        cy.get('[role=dialog] [data-snr-role="preview-item"]').should('have.length', 2);
        previewItem(textPath).find('[data-snr-role^="shared-"]').should('not.exist');
        previewItem(kindsPath(siteKey)).as('kinds').find('[data-snr-role="shared-item"]')
            .should('be.visible')
            .and('have.text', 'All languages')
            .and('have.attr', 'title', 'A field of this item is not translated: its change shows in every language of the site.');
        cy.get('@kinds').find('[data-snr-role="shared-field"]').should('not.be.visible');
        cy.get('@kinds').find('button[aria-expanded]').click();
        cy.get('@kinds').find('[data-snr-role="preview-property"]').should('have.length', 2);
        cy.get('@kinds').contains('[data-snr-role="preview-property"]', 'areaText').find('[data-snr-role="shared-field"]')
            .should('be.visible')
            .and('have.text', 'All languages')
            .and('have.attr', 'title', 'This field is not translated: the change shows in every language of the site.');
        cy.get('@kinds').contains('[data-snr-role="preview-property"]', 'smallText').find('[data-snr-role="shared-field"]').should('not.exist');
        cy.get('[data-snr-role="run-replace"]').click();
        cy.contains('Replace completed successfully!').should('be.visible');
        readProperty(kindsPath(siteKey), 'areaText', 'fr').its('value').should('eq', 'The Koala digs');
        readProperty(kindsPath(siteKey), 'smallText', 'fr').its('value').should('eq', 'Wombat petit');
        readProperty(textPath, 'text', 'fr').its('value').should('eq', 'Wombat texte');
    });

    it('marks no field on a site with one language', () => {
        previewEveryRow(oneLanguageSiteKey, 3);
        previewItem(kindsPath(oneLanguageSiteKey)).as('kinds').find('button[aria-expanded]').click();
        cy.get('@kinds').contains('[data-snr-role="preview-property"]', 'areaText').should('be.visible');
        cy.get('@kinds').find('[data-snr-role="preview-property"]').should('have.length', 2);
        cy.get('[role=dialog] [data-snr-role^="shared-"]').should('not.exist');
        cy.get('[data-snr-role="cancel-replace"]').click();
        readProperty(kindsPath(oneLanguageSiteKey), 'areaText').its('value').should('eq', 'The wombat digs');
    });
});
