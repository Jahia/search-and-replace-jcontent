import {abortAllWorkflows, deleteUser} from '@jahia/cypress';
import {
    PREVIEW,
    PREVIEW_SUMMARY,
    REPLACE,
    SEARCH,
    SearchNode,
    TestUser,
    addNodeTree,
    asRoot,
    createTestSite,
    createTestUser,
    deleteTestSite,
    gql,
    gqlOk,
    matchesOf,
    props,
    readProperty,
    uuidOf
} from '../support/snr';

describe('Search and replace - locked items and the messages of a failed item', () => {
    const siteKey = 'snr-locks';
    // The names hold no "heron": a match in a system name would be a row of its own
    const item = (name: string) => `/sites/${siteKey}/contents/snr/item-${name}`;
    // A French UI: the messages it shows come from its own strings, not from the server
    const admin: TestUser = {username: 'snr-locks-admin', password: 'snrAdmin1234'};
    const editor: TestUser = {username: 'snr-locks-editor', password: 'snrEditor1234'};
    const locked = ['by-editor', 'by-admin', 'deleted', 'workflow', 'late-two', 'late-three'];
    const lockedMessage = 'Un autre utilisateur a verrouillé ce contenu : remplacez une fois qu\'il est déverrouillé.';
    const longText = 'Heron walks. '.repeat(100);
    // 100 matches of 120 characters: more than the 10,240 characters of a short text
    const longReplacement = 'Egret '.repeat(20);

    const text = (name: string, value: string) => ({name: `item-${name}`, primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value}]});
    const textOf = (...uuids: string[]) => uuids.flatMap(uuid => props(uuid, 'text'));
    const plain = (value: string) => value.replace(/\s+/g, ' ').trim();
    const uuidsOf = (...names: string[]): Cypress.Chainable<string[]> =>
        gqlOk(asRoot(), 'query U($paths: [String!]!) { jcr { nodesByPath(paths: $paths) { uuid } } }', {paths: names.map(item)})
            .then(data => data.jcr.nodesByPath.map((node: {uuid: string}) => node.uuid));
    const matchOf = (nodes: SearchNode[], name: string) => matchesOf(nodes, item(name))[0];

    const LOCK = 'mutation Lock($path: String!) { jcr { mutateNode(pathOrId: $path) { lock } } }';
    // cy.request sends the browser's cookies: with the session of the open app, the call ran that session as the editor on Jahia 8.2.3.7
    const lockAsEditor = (path: string) => cy.getCookies().then(cookies => {
        cy.clearCookies();
        gqlOk(editor, LOCK, {path});
        cy.clearCookies();
        cookies.forEach(({name, value, ...options}) => cy.setCookie(name, value, options));
    });
    const resultChips = () => cy.get('[role=dialog] .moonstone-chip').then($chips => [...$chips].map(chip => chip.textContent));

    const searchInFrench = (term: string) => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Entrez le texte à rechercher..."]').should('be.visible').type(`${term}{enter}`);
    };

    // A back-office login holds a licence seat until its session expires (60 min): sign out.
    afterEach(() => cy.logout());

    before(() => {
        createTestSite(siteKey);
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'snr', type: 'jnt:contentFolder',
            children: [
                text('free', 'Heron free'),
                text('spare', 'Heron spare'),
                text('by-editor', 'Heron locked by the editor'),
                text('by-admin', 'Heron locked by the admin'),
                text('deleted', 'Heron marked for deletion'),
                text('workflow', 'Heron waiting for approval'),
                text('long', longText),
                // Locked between the search and the preview, between the preview and Replace
                text('late-one', 'Ibis late one'),
                text('late-two', 'Ibis late two'),
                text('late-three', 'Ibis late three')
            ]
        });
        createTestUser(admin, `/sites/${siteKey}`, ['site-administrator'], [{name: 'preferredLanguage', value: 'fr'}]);
        createTestUser(editor, `/sites/${siteKey}`, ['editor']);
        gqlOk(editor, LOCK, {path: item('by-editor')});
        gqlOk(admin, LOCK, {path: item('by-admin')});
        gqlOk(asRoot(), 'mutation Mark($path: String!) { jcr { mutateNode(pathOrId: $path) { markForDeletion(comment: "snr") } } }', {path: item('deleted')});
        gqlOk(asRoot(), 'mutation Start($path: String!) { jcr { mutateNode(pathOrId: $path) { startWorkflow(definition: "jBPM:1-step-publication", language: "en") } } }',
            {path: item('workflow')});
        // The workflow locks the item from a background job
        cy.waitUntil(() => gqlOk(asRoot(), SEARCH, {siteKey, term: 'heron', language: 'en'})
            .then(data => matchOf(data.searchAndReplace.searchNodes.nodes, 'workflow').notReplaceableReason === 'PUBLICATION_WORKFLOW'),
        {timeout: 30000, interval: 1000, errorMsg: 'the publication workflow locks its item'});
    });

    after(() => {
        // jContent, still open, fails on the count of workflow tasks once the workflow is aborted
        cy.window().then(win => win.location.replace('about:blank'));
        abortAllWorkflows();
        locked.forEach(name => gql(asRoot(), 'mutation Clear($path: String!) { jcr { mutateNode(pathOrId: $path) { clearAllLocks } } }', {path: item(name)}));
        deleteUser(admin.username);
        deleteUser(editor.username);
        deleteTestSite(siteKey);
    });

    it('gives a match of a locked item, the caller\'s own lock included, its lock as the reason it cannot be replaced', () => {
        gqlOk(admin, SEARCH, {siteKey, term: 'heron', language: 'en'}).then(data => {
            const nodes = data.searchAndReplace.searchNodes.nodes;
            expect(matchOf(nodes, 'free')).to.include({replaceable: true, notReplaceableReason: null});
            expect(matchOf(nodes, 'by-admin'), 'the caller holds the lock').to.include({replaceable: false, notReplaceableReason: 'LOCKED_BY_ME'});
            expect(matchOf(nodes, 'by-editor')).to.include({replaceable: false, notReplaceableReason: 'LOCKED'});
            expect(matchOf(nodes, 'deleted')).to.include({replaceable: false, notReplaceableReason: 'MARKED_FOR_DELETION'});
            expect(matchOf(nodes, 'workflow')).to.include({replaceable: false, notReplaceableReason: 'PUBLICATION_WORKFLOW'});
        });
        gqlOk(asRoot(), SEARCH, {siteKey, term: 'heron', language: 'en'}).then(data => {
            expect(matchOf(data.searchAndReplace.searchNodes.nodes, 'by-admin'), 'root does not hold the lock').to.include({replaceable: false, notReplaceableReason: 'LOCKED'});
        });
    });

    it('refuses a locked item in the preview, the summary and the replacement, and changes nothing of it', () => {
        uuidsOf('free', 'by-editor', 'deleted', 'workflow').then(([free, byEditor, deleted, workflow]) => {
            const variables = {siteKey, properties: textOf(free, byEditor, deleted, workflow), term: 'heron', replacement: 'Egret', language: 'en'};
            gqlOk(admin, PREVIEW, variables).its('searchAndReplace.previewReplace').should(previews => {
                expect(previews[0].failure).to.be.null;
                expect(previews[0].propertyPreviews[0].newValue).to.eq('Egret free');
                expect(previews.slice(1).map((preview: any) => preview.failure.reason)).to.deep.eq(['LOCKED', 'MARKED_FOR_DELETION', 'PUBLICATION_WORKFLOW']);
                expect(previews.slice(1).map((preview: any) => preview.propertyPreviews)).to.deep.eq([[], [], []]);
                expect(previews[3].error).to.eq('This item waits for publication approval: replace once the workflow ends');
            });
            gqlOk(admin, PREVIEW_SUMMARY, variables)
                .its('searchAndReplace.previewReplaceSummary').should('deep.eq', {occurrences: 1, properties: 1, items: 1, failedItems: 3});
            gqlOk(admin, REPLACE, {...variables, properties: textOf(byEditor, deleted, workflow)}).its('searchAndReplace.replaceInNodes').should(result => {
                expect(result.successfulNodes).to.be.empty;
                expect(result.failedNodes).to.have.members([byEditor, deleted, workflow]);
                expect(result.errors.map((error: any) => `${error.nodeUuid} ${error.reason}`))
                    .to.have.members([`${byEditor} LOCKED`, `${deleted} MARKED_FOR_DELETION`, `${workflow} PUBLICATION_WORKFLOW`]);
            });
        });
        readProperty(item('by-editor'), 'text', 'en').its('value').should('eq', 'Heron locked by the editor');
        readProperty(item('deleted'), 'text', 'en').its('value').should('eq', 'Heron marked for deletion');
        readProperty(item('workflow'), 'text', 'en').its('value').should('eq', 'Heron waiting for approval');
    });

    it('names the property and the bound of a value that a replacement would make too long', () => {
        uuidOf(item('long')).then(uuid => {
            const variables = {siteKey, properties: textOf(uuid), term: 'heron', replacement: longReplacement, language: 'en'};
            gqlOk(admin, PREVIEW, variables).its('searchAndReplace.previewReplace.0.failure').should(failure => {
                expect(failure).to.include({reason: 'VALUE_TOO_LONG', property: 'text', propertyLabel: 'Text'});
                expect(failure.maxLength).to.be.greaterThan(0);
                expect(failure.message)
                    .to.eq(`The replacement would make the property text longer than ${failure.maxLength} characters: use a shorter replacement term`);
            });
            gqlOk(admin, REPLACE, variables).its('searchAndReplace.replaceInNodes.errors.0')
                .should('include', {reason: 'VALUE_TOO_LONG', property: 'text', propertyLabel: 'Text'});
        });
        readProperty(item('long'), 'text', 'en').its('value').should('eq', longText);
    });

    it('greys out the row of a locked item and says why, in the language of the UI', () => {
        searchInFrench('heron');
        const reasons: Record<string, string> = {
            'Heron locked by the editor': 'un autre utilisateur a verrouillé le contenu',
            'Heron marked for deletion': 'le contenu est marqué pour suppression',
            'Heron waiting for approval': 'le contenu attend l\'approbation de sa publication',
            'Heron locked by the admin': 'vous avez verrouillé le contenu'
        };
        cy.contains('table thead th', 'Correspondance').invoke('index').then(column => {
            Object.entries(reasons).forEach(([value, reason]) => {
                cy.contains('table tbody tr', value).as('row');
                cy.get('@row').should('have.attr', 'data-snr-replaceable', 'false');
                cy.get('@row').find('td').eq(Number(column)).contains(reason).should('be.visible');
                cy.get('@row').find('input[type=checkbox]').should('have.css', 'pointer-events', 'none').and('not.be.checked');
            });
        });
    });

    it('says in the language of the UI which property a replacement would make too long, in the preview and after the replacement', () => {
        uuidOf(item('long')).then(uuid => gqlOk(admin, PREVIEW, {siteKey, properties: textOf(uuid), term: 'heron', replacement: longReplacement, language: 'en'}))
            .its('searchAndReplace.previewReplace.0.failure.maxLength').then((maxLength: number) => {
                const message = `Le remplacement rendrait Text (text) plus long que ${new Intl.NumberFormat('fr').format(maxLength)} caractères : `
                    + 'utilisez un terme de remplacement plus court.';
                const preview = () => {
                    cy.get('[data-snr-role="replace"]').click();
                    cy.get('input[placeholder="Entrez le texte de remplacement..."]').clear().type(longReplacement);
                    cy.get('[data-snr-role="preview"]').click();
                    cy.get('[data-snr-role="preview-failure"]').should($failure => expect(plain($failure.text())).to.eq(plain(message)));
                };
                searchInFrench('heron');
                cy.contains('table tbody tr', 'Heron walks.').find('input[type=checkbox]').click();
                preview();
                cy.get('[role=dialog]').should('not.contain.text', 'Rien ne changera');
                cy.get('[data-snr-role="run-replace"]').should('be.disabled');
                cy.get('[role=dialog]').contains('button', 'Annuler').click();
                // With a replaceable item too, the replacement runs and lists the failed item
                cy.contains('table tbody tr', 'Heron spare').find('input[type=checkbox]').click();
                preview();
                cy.get('[data-snr-role="run-replace"]').should('be.enabled').click();
                cy.get('[data-snr-role="replace-failure"]').should($failure => expect(plain($failure.text())).to.eq(plain(`${item('long')}: ${message}`)));
            });
        readProperty(item('long'), 'text', 'en').its('value').should('eq', longText);
    });

    it('refuses an item that the caller locked in the preview, the summary and the replacement, and keeps the lock', () => {
        const lockOwner = () => readProperty(item('by-admin'), 'jcr:lockOwner').its('value');
        lockOwner().should('eq', admin.username);
        uuidOf(item('by-admin')).then(uuid => {
            const variables = {siteKey, properties: textOf(uuid), term: 'admin', replacement: 'owner', language: 'en'};
            gqlOk(admin, PREVIEW, variables).its('searchAndReplace.previewReplace.0').should(preview => {
                expect(preview.failure.reason).to.eq('LOCKED_BY_ME');
                expect(preview.error).to.eq('You locked this item: unlock it in jContent before you replace');
                expect(preview.propertyPreviews).to.be.empty;
            });
            gqlOk(admin, PREVIEW_SUMMARY, variables).its('searchAndReplace.previewReplaceSummary')
                .should('deep.eq', {occurrences: 0, properties: 0, items: 0, failedItems: 1});
            gqlOk(admin, REPLACE, variables).its('searchAndReplace.replaceInNodes').should(result => {
                expect(result.successfulNodes).to.be.empty;
                expect(result.failedNodes).to.deep.eq([uuid]);
            });
        });
        readProperty(item('by-admin'), 'text', 'en').its('value').should('eq', 'Heron locked by the admin');
        lockOwner().should('eq', admin.username);
    });

    it('says at the preview that an item was locked since the search, then replaces the other item and names the locked one', () => {
        searchInFrench('ibis');
        cy.contains('table tbody tr', 'Ibis late one').find('input[type=checkbox]').click();
        cy.contains('table tbody tr', 'Ibis late two').find('input[type=checkbox]').click();
        cy.get('[data-snr-role="selected-count"]').should('have.text', '2 sélectionnés');
        lockAsEditor(item('late-two'));
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Entrez le texte de remplacement..."]').type('Spoonbill');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[data-snr-role="preview-summary"]').should('have.text', '1 occurrence dans 1 propriété de 1 contenu');
        cy.get('[data-snr-role="preview-summary-failed"]').should($failed => expect(plain($failed.text()))
            .to.eq(plain('1 contenu sélectionné n\'a pas pu être prévisualisé : le remplacement peut y échouer')));
        cy.get('[data-snr-role="preview-failure"]').should($failure => expect(plain($failure.text())).to.eq(plain(lockedMessage)));
        cy.get('[data-snr-role="run-replace"]').should('be.enabled').and('have.text', 'Remplacer dans 1 contenu').click();
        cy.get('[role=dialog]').contains('Remplacement terminé avec quelques erreurs').should('be.visible');
        resultChips().should('deep.eq', ['1 Réussi', '1 Propriétés Mises à Jour', '1 Échoué']);
        cy.get('[data-snr-role="replace-failure"]').should($failure => expect(plain($failure.text())).to.eq(plain(`${item('late-two')}: ${lockedMessage}`)));
        readProperty(item('late-one'), 'text', 'en').its('value').should('eq', 'Spoonbill late one');
        readProperty(item('late-two'), 'text', 'en').its('value').should('eq', 'Ibis late two');
    });

    it('says after Replace that the only item was locked since the preview, and changes nothing', () => {
        searchInFrench('ibis');
        cy.contains('table tbody tr', 'Ibis late two').should('have.attr', 'data-snr-replaceable', 'false');
        cy.contains('table tbody tr', 'Ibis late three').find('input[type=checkbox]').click();
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Entrez le texte de remplacement..."]').type('Spoonbill');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[data-snr-role="preview-summary"]').should('have.text', '1 occurrence dans 1 propriété de 1 contenu');
        cy.get('[data-snr-role="run-replace"]').should('be.enabled').and('have.text', 'Remplacer dans 1 contenu')
            .then(() => lockAsEditor(item('late-three')));
        cy.get('[data-snr-role="run-replace"]').click();
        cy.get('[role=dialog]').contains('Échec du remplacement').should('be.visible');
        resultChips().should('deep.eq', ['0 Réussi', '0 Propriétés Mises à Jour', '1 Échoué']);
        cy.get('[data-snr-role="replace-failure"]').should($failure => expect(plain($failure.text())).to.eq(plain(`${item('late-three')}: ${lockedMessage}`)));
        readProperty(item('late-three'), 'text', 'en').its('value').should('eq', 'Ibis late three');
    });
});
