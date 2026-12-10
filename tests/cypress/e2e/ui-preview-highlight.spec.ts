import {deleteUser} from '@jahia/cypress';
import {TestUser, addNodeTree, createTestSite, createTestUser, deleteTestSite} from '../support/snr';
import {search} from '../support/ui';

// Each text already holds the replacement, "Elves", in two cases, next to the term that the replacement changes
const plainText = (name: string, value: string) => ({name, primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value}]});
const richText = (name: string, value: string) => ({name, primaryNodeType: 'jnt:bigText', properties: [{name: 'text', language: 'en', value}]});

// The text of a value of the preview, with each highlighted part in brackets
const markedText = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent || '';
    }

    if (node.nodeName === 'MARK') {
        return `[${node.textContent}]`;
    }

    return [...node.childNodes].map(markedText).join('');
};

// Each property of the preview as "current value -> new value", every item unfolded first
const previewShouldBe = (values: string[]) => {
    cy.get('[role=dialog] [data-snr-role="preview-item"] button[aria-expanded="false"]').each($header => cy.wrap($header).click());
    cy.get('[role=dialog] [data-snr-role="preview-property"]').should($properties => {
        const shown = [...$properties].map(property => [...(property.lastElementChild?.children || [])].map(markedText).join(' -> '));
        expect(shown.sort()).to.deep.equal([...values].sort());
    });
};

describe('Search and replace - highlight of the preview', () => {
    const siteKey = 'snr-highlight';
    const admin: TestUser = {username: 'snr-highlight-admin', password: 'snrAdmin1234'};

    before(() => {
        createTestSite(siteKey);
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'snr', type: 'jnt:contentFolder',
            children: [
                plainText('plain', 'Orcs fight, Elves watch, elves sing, orcs flee'),
                richText('rich', '<p>Orcs fight. The <em>Elves</em> watch, elves sing, <strong>orcs</strong> flee.</p>')
            ]
        });
        createTestUser(admin, `/sites/${siteKey}`, ['site-administrator']);
    });

    afterEach(() => cy.logout());

    after(() => {
        deleteUser(admin.username);
        deleteTestSite(siteKey);
    });

    it('highlights in the new value the text that the replacement writes, and no word that was already there', () => {
        search(admin, siteKey, 'orcs');
        cy.get('table tbody tr').should('have.length', 2);
        cy.get('table thead input[type=checkbox]').click();
        cy.get('[data-snr-role="replace"]').click();
        cy.get('#snr-replacement-term').type('Elves');
        cy.get('[data-snr-role="preview"]').click();
        previewShouldBe([
            '[Orcs] fight, Elves watch, elves sing, [orcs] flee -> [Elves] fight, Elves watch, elves sing, [Elves] flee',
            '[Orcs] fight. The Elves watch, elves sing, [orcs] flee. -> [Elves] fight. The Elves watch, elves sing, [Elves] flee.'
        ]);
    });
});
