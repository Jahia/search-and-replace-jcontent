import {deleteUser} from '@jahia/cypress';
import {TestUser, addNodeTree, createTestSite, createTestUser, deleteTestSite, readProperty} from '../support/snr';
import {numbers, operationOf, search} from '../support/ui';

// Each case searches its own term in a plain text and a rich text, then writes "wood Elves" through the dialog.
// Against "Gnomes", "gnomes", "GNOMES" and "gNOMES", the four rules of Keep original case give four different values.
const plainText = (name: string, value: string) => ({name, primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value}]});
const richText = (name: string, value: string) => ({name, primaryNodeType: 'jnt:bigText', properties: [{name: 'text', language: 'en', value}]});

const KEEP_ORIGINAL = 'Keep original case';
const AS_TYPED = 'Strictly apply case';

const keepOriginal = () => cy.get('#snr-replacement-case-keep-original');
const asTyped = () => cy.get('#snr-replacement-case-as-typed');
const chooseCase = (label: string) => cy.contains('[data-snr-role="replacement-case"] label', label).click();
const hint = () => cy.get('[data-snr-role="replacement-case-hint"]');
const replacementField = () => cy.get('#snr-replacement-term');

// The new value of each property of the preview, every item unfolded first
const unfoldPreview = () => cy.get('[role=dialog] [data-snr-role="preview-item"] button[aria-expanded="false"]').each($header => cy.wrap($header).click());
const previewValuesShouldBe = (values: string[]) => cy.get('[role=dialog] [data-snr-role="preview-property"]').should($properties => {
    expect([...$properties].map(property => property.lastElementChild?.lastElementChild?.textContent).sort()).to.deep.equal([...values].sort());
});

// Selects every result, opens the dialog and types the replacement
const openReplace = (replacement: string) => {
    cy.get('table thead input[type=checkbox]').click();
    cy.get('[data-snr-role="replace"]').click();
    cy.get('[role=dialog]').should('be.visible');
    replacementField().type(replacement);
};

const replaceAndExpectCase = (replacementCase: string) => {
    cy.get('[data-snr-role="run-replace"]').should('be.enabled').click();
    cy.contains('Replace completed successfully!').should('be.visible');
    cy.wait('@replace').its('request.body').then(body => {
        expect(operationOf(body, 'ReplaceInNodesMutation')?.variables?.replacementCase, 'the case sent').to.eq(replacementCase);
    });
};

describe('Search and replace - case of the replacement', () => {
    const siteKey = 'snr-case';
    const contents = `/sites/${siteKey}/contents/snr`;
    const admin: TestUser = {username: 'snr-case-admin', password: 'snrAdmin1234'};
    const frenchAdmin: TestUser = {username: 'snr-case-admin-fr', password: 'snrAdmin1234'};
    const valueOf = (name: string) => readProperty(`${contents}/${name}`, 'text', 'en').its('value');

    before(() => {
        createTestSite(siteKey);
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'snr', type: 'jnt:contentFolder',
            children: [
                plainText('layout', 'Hobbits of the Shire'),
                plainText('as-typed-plain', 'Gnomes tinker, the gnomes build, GNOMES cheer, gNOMES nap'),
                richText('as-typed-rich', '<p>Gnomes tinker. The <em>gnomes</em> build. <strong>GNOMES</strong> cheer.</p>'),
                plainText('keep-plain', 'Dwarves dig, the dwarves sing, DWARVES march, dWARVES hide'),
                richText('keep-rich', '<p>Dwarves dig. The <em>dwarves</em> sing. <strong>DWARVES</strong> march.</p>'),
                plainText('match-plain', 'Trolls under bridges, trolls in caves'),
                richText('match-rich', '<p>Trolls under bridges. The <em>trolls</em> in caves.</p>'),
                plainText('case-only-plain', 'Orcs march, the orcs camp'),
                richText('case-only-rich', '<p>Orcs march. The <em>orcs</em> camp.</p>'),
                ...numbers(21).map(number => plainText(`french-${number}`, `Kobold ${number}`))
            ]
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

    afterEach(() => cy.logout());

    after(() => {
        deleteUser(admin.username);
        deleteUser(frenchAdmin.username);
        deleteTestSite(siteKey);
    });

    it('shows the two options under the replacement field, left-aligned with it, at every width', () => {
        cy.viewport(1440, 900);
        search(admin, siteKey, 'hobbits');
        cy.get('table tbody tr').should('have.length', 1);
        openReplace('halflings');
        cy.get('[role=dialog] [data-snr-role="replacement-case"] label').should('have.length', 2).then($labels => {
            expect([...$labels].map(label => label.textContent)).to.deep.equal([KEEP_ORIGINAL, AS_TYPED]);
        });
        hint().should('not.exist');
        cy.get('[data-snr-role="replace-terms"]').should($card => {
            const rect = (selector: string) => ($card[0].querySelector(selector) as HTMLElement).getBoundingClientRect();
            const field = rect('#snr-replacement-term');
            const label = rect('label[for="snr-replacement-term"]');
            const preview = rect('[data-snr-role="preview"]');
            const [first, second] = [...$card[0].querySelectorAll('[data-snr-role="replacement-case"] label')].map(item => item.getBoundingClientRect());
            expect({
                underTheField: first.top >= field.bottom,
                alignedWithTheLabel: Math.abs(first.left - label.left) <= 1,
                oneUnderTheOther: second.top >= first.bottom,
                previewRightAfterTheField: preview.left > field.right && preview.left - field.right <= 24 && preview.top < field.bottom
            }).to.deep.equal({underTheField: true, alignedWithTheLabel: true, oneUnderTheOther: true, previewRightAfterTheField: true});
        });
        cy.viewport(400, 800);
        cy.get('[data-snr-role="replace-terms"]').should($card => {
            const card = $card[0].getBoundingClientRect();
            const field = ($card[0].querySelector('#snr-replacement-term') as HTMLElement).getBoundingClientRect();
            const labels = [...$card[0].querySelectorAll('[data-snr-role="replacement-case"] label')].map(item => item.getBoundingClientRect());
            expect({
                underTheField: labels.every(label => label.top >= field.bottom),
                insideTheCard: labels.every(label => label.left >= card.left && label.right <= card.right && label.bottom <= card.bottom)
            }).to.deep.equal({underTheField: true, insideTheCard: true});
        });
    });

    it('writes the replacement as typed by default, with Strictly apply case', () => {
        search(admin, siteKey, 'gnomes');
        cy.get('table tbody tr').should('have.length', 2);
        openReplace('wood Elves');
        asTyped().should('be.checked').and('be.enabled');
        keepOriginal().should('not.be.checked').and('be.enabled');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[data-snr-role="preview-summary"]').should('have.text', '7 occurrences in 2 properties in 2 content items');
        unfoldPreview();
        previewValuesShouldBe([
            'wood Elves tinker, the wood Elves build, wood Elves cheer, wood Elves nap',
            'wood Elves tinker. The wood Elves build. wood Elves cheer.'
        ]);
        replaceAndExpectCase('AS_TYPED');
        valueOf('as-typed-plain').should('eq', 'wood Elves tinker, the wood Elves build, wood Elves cheer, wood Elves nap');
        valueOf('as-typed-rich').should('eq', '<p>wood Elves tinker. The <em>wood Elves</em> build. <strong>wood Elves</strong> cheer.</p>');
    });

    it('writes the replacement in the case of each hit with Keep original case, and outdates the preview when the option changes', () => {
        search(admin, siteKey, 'dwarves');
        cy.get('table tbody tr').should('have.length', 2);
        openReplace('wood Elves');
        chooseCase(KEEP_ORIGINAL);
        keepOriginal().should('be.checked');
        asTyped().should('not.be.checked');
        cy.get('[data-snr-role="preview"]').click();
        unfoldPreview();
        previewValuesShouldBe([
            'Wood Elves dig, the wood elves sing, WOOD ELVES march, wood Elves hide',
            'Wood Elves dig. The wood elves sing. WOOD ELVES march.'
        ]);
        chooseCase(AS_TYPED);
        cy.get('[data-snr-role="preview-outdated"]').should('be.visible');
        cy.get('[data-snr-role="run-replace"]').should('be.disabled');
        chooseCase(KEEP_ORIGINAL);
        cy.get('[data-snr-role="preview-outdated"]').should('not.exist');
        replaceAndExpectCase('KEEP_ORIGINAL');
        valueOf('keep-plain').should('eq', 'Wood Elves dig, the wood elves sing, WOOD ELVES march, wood Elves hide');
        valueOf('keep-rich').should('eq', '<p>Wood Elves dig. The <em>wood elves</em> sing. <strong>WOOD ELVES</strong> march.</p>');
    });

    it('greys both options out with Match case, says why, and writes the replacement as typed', () => {
        search(admin, siteKey, 'trolls');
        cy.get('table tbody tr').should('have.length', 2);
        cy.contains('label', 'Match case').find('input[type=checkbox]').click();
        cy.contains('label', 'Match case').find('input[type=checkbox]').should('be.checked');
        cy.get('[data-snr-role="search"]').click();
        cy.get('table tbody tr').should('have.length', 2);
        openReplace('wood Elves');
        keepOriginal().should('be.disabled').and('not.be.checked');
        asTyped().should('be.disabled').and('be.checked');
        cy.get('[data-snr-role="replacement-case"] label').each($label => cy.wrap($label).should('have.attr', 'aria-disabled', 'true'));
        hint().should('have.text', 'Match case is on: the replacement is written as typed.');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[data-snr-role="preview-summary"]').should('have.text', '2 occurrences in 2 properties in 2 content items');
        unfoldPreview();
        previewValuesShouldBe(['Trolls under bridges, wood Elves in caves', 'Trolls under bridges. The wood Elves in caves.']);
        replaceAndExpectCase('AS_TYPED');
        valueOf('match-plain').should('eq', 'Trolls under bridges, wood Elves in caves');
        valueOf('match-rich').should('eq', '<p>Trolls under bridges. The <em>wood Elves</em> in caves.</p>');
    });

    it('greys Keep original case out for a replacement that only changes the case, and gives the choice back after', () => {
        search(admin, siteKey, 'orcs');
        cy.get('table tbody tr').should('have.length', 2);
        openReplace('Uruks');
        chooseCase(KEEP_ORIGINAL);
        keepOriginal().should('be.checked');
        replacementField().clear().type('ORCS');
        keepOriginal().should('be.disabled').and('not.be.checked');
        asTyped().should('be.enabled').and('be.checked');
        hint().should('have.text', 'The replacement only changes the case: it is written as typed.');
        replacementField().clear().type('Uruks');
        keepOriginal().should('be.enabled').and('be.checked');
        hint().should('not.exist');
        replacementField().clear().type('ORCS');
        asTyped().should('be.checked');
        cy.get('[data-snr-role="preview"]').click();
        unfoldPreview();
        previewValuesShouldBe(['ORCS march, the ORCS camp', 'ORCS march. The ORCS camp.']);
        replaceAndExpectCase('AS_TYPED');
        valueOf('case-only-plain').should('eq', 'ORCS march, the ORCS camp');
        valueOf('case-only-rich').should('eq', '<p>ORCS march. The <em>ORCS</em> camp.</p>');
    });

    it('names the options and the counts in French, with no sentence that repeats the count', () => {
        cy.login(frenchAdmin.username, frenchAdmin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Entrez le texte à rechercher..."]').should('be.visible').type('kobold{enter}');
        cy.get('table tbody tr').should('have.length', 21);
        cy.get('table thead input[type=checkbox]').click();
        cy.get('[data-snr-role="replace"]').click();
        cy.get('[role=dialog] [data-snr-role="replace-terms"] h3').should('have.text', 'Remplacer dans 21 propriétés');
        cy.get('[role=dialog] [data-snr-role="replacement-case"] label').then($labels => {
            expect([...$labels].map(label => label.textContent)).to.deep.equal(["Conserver la casse d'origine", 'Appliquer strictement la casse']);
        });
        replacementField().type('KOBOLD');
        hint().should('have.text', 'Le remplacement ne change que la casse : il est écrit tel que saisi.');
        replacementField().clear().type('lutin');
        hint().should('not.exist');
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[data-snr-role="preview-summary"]').should('have.text', '21 occurrences dans 21 propriétés de 21 contenus');
        cy.get('[role=dialog]').contains('1-20 sur 21').should('be.visible');
        cy.get('[data-snr-role="run-replace"]').should('have.text', 'Remplacer dans 21 contenus');
        cy.get('[data-snr-role="replace-preview"]').should('not.contain.text', 'sur toutes les pages');
        cy.get('[data-snr-role="cancel-replace"]').click();
        cy.get('[role=dialog]').should('not.exist');
        cy.contains('label', 'Respecter la casse').find('input[type=checkbox]').click();
        cy.contains('label', 'Respecter la casse').find('input[type=checkbox]').should('be.checked');
        cy.get('input[placeholder="Entrez le texte à rechercher..."]').clear().type('Kobold{enter}');
        cy.get('table tbody tr').should('have.length', 21);
        cy.get('table thead input[type=checkbox]').click();
        cy.get('[data-snr-role="replace"]').click();
        hint().should('have.text', 'Respecter la casse est activé : le remplacement est écrit tel que saisi.');
        keepOriginal().should('be.disabled');
        asTyped().should('be.disabled').and('be.checked');
    });
});
