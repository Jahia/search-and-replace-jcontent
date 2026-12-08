import {deleteUser, publishAndWaitJobEnding} from '@jahia/cypress';
import {TestUser, addNodeTree, asRoot, createTestSite, createTestUser, deleteTestSite, gqlOk, readProperty} from '../support/snr';
import {waitForPublications} from '../support/snapshot';
import {search} from '../support/ui';

describe('Search and replace - the publication status filter and column', () => {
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
        badges().should($badges => expect(statusesOf($badges)).to.deep.eq(['PUBLISHED', 'PUBLISHED']));
    });

    const badges = () => cy.get('table tbody [data-snr-role="publication-status"]');
    const statusesOf = ($badges: JQuery) => [...$badges].map(badge => badge.dataset.snrStatus);
    // The label and the Moonstone colour of each badge
    const BADGES: Record<string, [string, string]> = {
        NEVER_PUBLISHED: ['Never published', 'default'],
        UNPUBLISHED: ['Unpublished', 'default'],
        MARKED_FOR_DELETION: ['Marked for deletion', 'danger'],
        PUBLISHED: ['Published', 'success'],
        MODIFIED: ['Modified', 'warning']
    };
    // A label that ellipsis cuts is narrower than its text
    const isCut = (badge: HTMLElement) => [...badge.querySelectorAll('span')].some(part => part.scrollWidth > part.clientWidth);
    const deletionBadge = () => cy.get('table tbody [data-snr-status="MARKED_FOR_DELETION"]').first();

    it('shows the status of each item in a Current status column between Content Type and Path, with the label of the filter and the colour of jContent', () => {
        search(admin, siteKey, 'quokka');
        cy.get('table thead th').should($headers => {
            const names = [...$headers].map(header => header.textContent?.trim());
            expect(names.indexOf('Current status'), 'Current status after Content Type').to.be.greaterThan(-1).and.eq(names.indexOf('Content Type') + 1);
            expect(names.indexOf('Path'), 'Path after Current status').to.eq(names.indexOf('Current status') + 1);
        });
        // The name of the item ends the path of its row
        cy.get('table tbody tr').should($rows => {
            const statuses = Object.fromEntries([...$rows].map(row => [
                row.querySelector('[data-snr-column="path"]')?.textContent?.match(/\/statuses\/([a-z-]+)$/)?.[1],
                row.querySelector<HTMLElement>('[data-snr-role="publication-status"]')?.dataset.snrStatus
            ]));
            expect(statuses).to.deep.eq({
                published: 'PUBLISHED', modified: 'MODIFIED', unpublished: 'UNPUBLISHED',
                deleted: 'MARKED_FOR_DELETION', never: 'NEVER_PUBLISHED', 'never-deleted': 'MARKED_FOR_DELETION'
            });
        });
        badges().each($badge => {
            const [label, color] = BADGES[$badge.attr('data-snr-status') as string];
            expect($badge).to.have.text(label).and.have.attr('title', label);
            expect($badge).to.have.class(`moonstone-color_${color}`);
        });
        tickStatuses('MODIFIED');
        cy.get('[data-snr-role="search"]').click();
        expectRows('Quokka modified again');
        badges().should($badges => expect(statusesOf($badges)).to.deep.eq(['MODIFIED']));
    });

    it('sorts the Current status column in the order of the filter', () => {
        const order = ['NEVER_PUBLISHED', 'UNPUBLISHED', 'MARKED_FOR_DELETION', 'MARKED_FOR_DELETION', 'PUBLISHED', 'MODIFIED'];
        search(admin, siteKey, 'quokka');
        cy.get('table tbody tr').should('have.length', 6);
        cy.contains('table thead th', 'Current status').click();
        cy.contains('table thead th', 'Current status').should('have.attr', 'aria-sort', 'ascending');
        badges().should($badges => expect(statusesOf($badges)).to.deep.eq(order));
        cy.contains('table thead th', 'Current status').click();
        cy.contains('table thead th', 'Current status').should('have.attr', 'aria-sort', 'descending');
        badges().should($badges => expect(statusesOf($badges)).to.deep.eq([...order].reverse()));
    });

    it('shows the whole badge of the longest label at 1600, 1280 and 880 px, with the whole label in its title', () => {
        search(admin, siteKey, 'quokka');
        [1600, 1280, 880].forEach(windowWidth => {
            cy.viewport(windowWidth, 900);
            deletionBadge().should('have.text', 'Marked for deletion').and('have.attr', 'title', 'Marked for deletion')
                .and($badge => expect(isCut($badge[0]), `cut at ${windowWidth} px`).to.eq(false));
        });
    });

    it('names the column and the badges in French, with the whole badge of the longest French label at 1600, 1280 and 880 px', () => {
        cy.login(frenchAdmin.username, frenchAdmin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Entrez le texte à rechercher..."]').should('be.visible').type('quokka{enter}');
        cy.get('table tbody tr').should('have.length', 6);
        // The table scrolls in a window 1440 px wide: the column shows once scrolled into view
        cy.contains('table thead th', 'Statut actuel').scrollIntoView().should('be.visible');
        cy.get('table tbody [data-snr-status="MODIFIED"]').should('have.text', 'Modifié');
        [1600, 1280, 880].forEach(windowWidth => {
            cy.viewport(windowWidth, 900);
            deletionBadge().should('have.text', 'Marqué pour suppression').and('have.attr', 'title', 'Marqué pour suppression')
                .and($badge => expect(isCut($badge[0]), `cut at ${windowWidth} px`).to.eq(false));
        });
    });

    it('shows a published item as Modified after a Replace in it, as jContent does', () => {
        const path = `${folder}/to-replace`;
        search(admin, siteKey, 'wombat');
        cy.get('table tbody tr').should('have.length', 1);
        badges().should('have.attr', 'data-snr-status', 'PUBLISHED');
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
        badges().should('have.attr', 'data-snr-status', 'MODIFIED').and('have.text', 'Modified');
        gqlOk(asRoot(), `query Status($path: String!) { jcr { nodeByPath(path: $path) {
            aggregatedPublicationInfo(language: "en") { publicationStatus } } } }`, {path})
            .its('jcr.nodeByPath.aggregatedPublicationInfo.publicationStatus').should('eq', 'MODIFIED');
    });
});
