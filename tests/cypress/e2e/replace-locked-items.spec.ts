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
    const locked = ['by-editor', 'by-admin', 'deleted', 'workflow'];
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

    const searchInFrench = (term: string) => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Entrez le texte à rechercher..."]').should('be.visible').type(`${term}{enter}`);
    };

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
                text('long', longText)
            ]
        });
        createTestUser(admin, `/sites/${siteKey}`, ['site-administrator'], [{name: 'preferredLanguage', value: 'fr'}]);
        createTestUser(editor, `/sites/${siteKey}`, ['editor']);
        const lock = 'mutation Lock($path: String!) { jcr { mutateNode(pathOrId: $path) { lock } } }';
        gqlOk(editor, lock, {path: item('by-editor')});
        gqlOk(admin, lock, {path: item('by-admin')});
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

    it('gives a match of an item locked against the caller its lock as the reason it cannot be replaced', () => {
        gqlOk(admin, SEARCH, {siteKey, term: 'heron', language: 'en'}).then(data => {
            const nodes = data.searchAndReplace.searchNodes.nodes;
            expect(matchOf(nodes, 'free')).to.include({replaceable: true, notReplaceableReason: null});
            expect(matchOf(nodes, 'by-admin'), 'the caller holds the lock').to.include({replaceable: true, notReplaceableReason: null});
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
            'Heron waiting for approval': 'le contenu attend l\'approbation de sa publication'
        };
        Object.entries(reasons).forEach(([value, reason]) => {
            cy.contains('table tbody tr', value).as('row');
            cy.get('@row').should('have.attr', 'data-snr-replaceable', 'false');
            cy.get('@row').contains(reason).should('be.visible');
            cy.get('@row').find('input[type=checkbox]').should('have.css', 'pointer-events', 'none').and('not.be.checked');
        });
        cy.contains('table tbody tr', 'Heron locked by the admin').as('ownLock');
        cy.get('@ownLock').should('not.have.attr', 'data-snr-replaceable');
        cy.get('@ownLock').find('input[type=checkbox]').should('not.have.css', 'pointer-events', 'none');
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
});
