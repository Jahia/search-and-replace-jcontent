import {deleteUser, publishAndWaitJobEnding} from '@jahia/cypress';
import {TestUser, addNodeTree, asRoot, createTestSite, createTestUser, deleteTestSite, gqlOk, readProperty} from '../support/snr';
import {waitForPublications} from '../support/snapshot';
import {search} from '../support/ui';
import {movePointerAway, movePointerOver} from '../support/pointer';

describe('Search and replace - the publication status filter and the status on the left edge of each row', () => {
    const siteKey = 'snr-ui-publication';
    const folder = `/sites/${siteKey}/contents/statuses`;
    const admin: TestUser = {username: 'snr-ui-publication-admin', password: 'snrAdmin1234'};
    const frenchAdmin: TestUser = {username: 'snr-ui-publication-fr', password: 'snrAdmin1234'};

    const text = (name: string, en: string, fr?: string) => ({
        name, primaryNodeType: 'jnt:text',
        properties: [{name: 'text', language: 'en', value: en}, ...(fr ? [{name: 'text', language: 'fr', value: fr}] : [])]
    });

    // One item per status in English. "modified" changes in English only, so it stays published in French.
    // "to-replace" is published and matches another term, for a Replace that leaves the other items as they are.
    before(() => {
        createTestSite(siteKey);
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'statuses', type: 'jnt:contentFolder',
            children: [
                text('published', 'Quokka published', 'Quokka publié'),
                text('modified', 'Quokka modified', 'Quokka modifié'),
                text('unpublished', 'Quokka unpublished', 'Quokka dépublié'),
                text('deleted', 'Quokka marked for deletion', 'Quokka marqué pour suppression'),
                text('to-replace', 'Wombat to replace')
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
        createTestUser(frenchAdmin, `/sites/${siteKey}`, ['site-administrator'], [{name: 'preferredLanguage', value: 'fr'}]);
    });

    // A back-office login holds a licence seat until its session expires (60 min): sign out.
    afterEach(() => cy.logout());

    after(() => {
        deleteUser(admin.username);
        deleteUser(frenchAdmin.username);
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
        statuses().should($statuses => expect(statusesOf($statuses)).to.deep.eq(['PUBLISHED', 'PUBLISHED']));
    });

    const statuses = () => cy.get('table tbody [data-snr-role="publication-status"]');
    const statusesOf = ($statuses: JQuery) => [...$statuses].map(status => status.dataset.snrStatus);
    // The status of the row whose path ends with the name of the item
    const statusOf = (name: string) => cy.contains('table tbody [data-snr-column="path"]', new RegExp(`/statuses/${name}$`))
        .parents('tr').find('[data-snr-role="publication-status"]');
    // jContent's colour of each status, as the browser computes the variable of jContent's theme
    const COLOURS: Record<string, string> = {
        NEVER_PUBLISHED: '--color-gray_dark', UNPUBLISHED: '--color-gray', MARKED_FOR_DELETION: '--color-danger',
        PUBLISHED: '--color-success', MODIFIED: '--color-warning'
    };
    const colourOf = (doc: Document, variable: string) => {
        const probe = doc.createElement('div');
        probe.style.backgroundColor = `var(${variable})`;
        doc.body.appendChild(probe);
        const colour = doc.defaultView!.getComputedStyle(probe).backgroundColor;
        probe.remove();
        return colour;
    };
    const detailsWidth = ($status: JQuery) => $status.find('[data-snr-role="publication-status-details"]')[0].getBoundingClientRect().width;

    it('shows the status of each item as a border on the left edge of its row, in the colour of jContent, and no Current status column', () => {
        search(admin, siteKey, 'quokka');
        cy.get('table thead th').should($headers => expect([...$headers].map(header => header.textContent?.trim())).not.to.include('Current status'));
        cy.get('[data-snr-role="column-chooser"]').click();
        cy.get('[data-snr-role="column-menu"]').should('not.contain.text', 'Current status');
        cy.focused().type('{esc}');
        cy.get('table tbody tr').should($rows => {
            const byName = Object.fromEntries([...$rows].map(row => [
                row.querySelector('[data-snr-column="path"]')?.textContent?.match(/\/statuses\/([a-z-]+)$/)?.[1],
                row.querySelector<HTMLElement>('[data-snr-role="publication-status"]')?.dataset.snrStatus
            ]));
            expect(byName).to.deep.eq({
                published: 'PUBLISHED', modified: 'MODIFIED', unpublished: 'UNPUBLISHED',
                deleted: 'MARKED_FOR_DELETION', never: 'NEVER_PUBLISHED', 'never-deleted': 'MARKED_FOR_DELETION'
            });
        });
        cy.document().then(doc => {
            const expected = Object.fromEntries(Object.entries(COLOURS).map(([status, variable]) => [status, colourOf(doc, variable)]));
            expect(new Set(Object.values(expected)).size, 'five colours').to.eq(5);
            Object.values(expected).forEach(colour => expect(colour).not.to.eq('rgba(0, 0, 0, 0)'));
            cy.get('table tbody tr').each($row => {
                const $status = $row.find('[data-snr-role="publication-status"]');
                const border = $status.find('[data-snr-role="publication-status-border"]')[0];
                const rowBox = $row[0].getBoundingClientRect();
                const borderBox = border.getBoundingClientRect();
                expect(getComputedStyle(border).backgroundColor, $status.attr('data-snr-status')).to.eq(expected[$status.attr('data-snr-status') as string]);
                expect(borderBox.left, 'on the left edge of the row').to.be.closeTo(rowBox.left, 1);
                expect(borderBox.width).to.eq(6);
                expect(borderBox.height, 'as high as the row').to.be.closeTo(rowBox.height, 2);
                expect(detailsWidth($status), 'closed').to.eq(0);
            });
        });
    });

    it('opens the border under the pointer on who set the status and when, as jContent does', () => {
        search(admin, siteKey, 'quokka');
        const expectOpensOn = (name: string, message: RegExp) => {
            statusOf(name).find('[data-snr-role="publication-status-border"]').then(movePointerOver);
            statusOf(name).should($status => expect(detailsWidth($status)).to.be.greaterThan(100))
                .find('[data-snr-role="publication-status-details"]').invoke('text').should('match', message);
            movePointerAway();
            statusOf(name).should($status => expect(detailsWidth($status)).to.eq(0));
        };
        expectOpensOn('published', /^Published by root on .*\d{4}/);
        expectOpensOn('modified', /^Modified by root on .*\d{4}/);
        expectOpensOn('deleted', /^Marked for deletion by root on .*\d{4}/);
        expectOpensOn('never-deleted', /^Marked for deletion by root on .*\d{4}/);
        expectOpensOn('unpublished', /^This content has been unpublished$/);
        expectOpensOn('never', /^This content has never been published$/);
    });

    it('names who set the status and when in French', () => {
        cy.login(frenchAdmin.username, frenchAdmin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Entrez le texte à rechercher..."]').should('be.visible').type('quokka{enter}');
        cy.get('table tbody tr').should('have.length', 6);
        statusOf('modified').find('[data-snr-role="publication-status-border"]').then(movePointerOver);
        statusOf('modified').find('[data-snr-role="publication-status-details"]').invoke('text').should('match', /^Modifié par root le .*\d{4}/);
        statusOf('never').find('[data-snr-role="publication-status-details"]').should('have.text', "Ce contenu n'a jamais été publié");
        movePointerAway();
    });

    it('shows a published item as Modified after a Replace in it, as jContent does', () => {
        const path = `${folder}/to-replace`;
        search(admin, siteKey, 'wombat');
        cy.get('table tbody tr').should('have.length', 1);
        statuses().should('have.attr', 'data-snr-status', 'PUBLISHED');
        cy.get('table tbody tr input[type=checkbox]').click();
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type('Numbat');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[role=dialog] [data-snr-role="preview-item"]').should('have.length', 1);
        cy.get('[data-snr-role="run-replace"]').click();
        cy.get('[role=dialog]').contains('Replace completed successfully!').should('be.visible');
        readProperty(path, 'text', 'en').its('value').should('eq', 'Numbat to replace');
        cy.get('[role=dialog]').contains('button', 'Close').click();
        cy.get('input[placeholder="Enter text to search for..."]').clear().type('numbat{enter}');
        cy.get('table tbody tr').should('have.length', 1);
        statuses().should('have.attr', 'data-snr-status', 'MODIFIED')
            .find('[data-snr-role="publication-status-details"]').invoke('text').should('match', /^Modified by snr-ui-publication-admin on /);
        gqlOk(asRoot(), `query Status($path: String!) { jcr { nodeByPath(path: $path) {
            aggregatedPublicationInfo(language: "en") { publicationStatus } } } }`, {path})
            .its('jcr.nodeByPath.aggregatedPublicationInfo.publicationStatus').should('eq', 'MODIFIED');
    });
});
