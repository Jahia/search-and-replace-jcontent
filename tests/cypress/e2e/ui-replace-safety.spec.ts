import {deleteUser} from '@jahia/cypress';
import {TestUser, addNodeTree, createTestSite, createTestUser, deleteTestSite, uuidOf} from '../support/snr';
import {ALL_KINDS_TYPE, installTestDefinitions, uninstallTestDefinitions} from '../support/testDefinitions';
import {Snapshot, edited, expectChanges, publishAll, snapshot} from '../support/snapshot';

/**
 * The editor's flow in jContent, with real clicks: search, select some rows, replace, then read every
 * stored value of the site in both workspaces and both languages. Only the selected pairs of item and
 * property change: not a row left unselected, not a row selected before a new search or a change of language,
 * not a row that cannot be replaced, not the other language, not the live workspace. Each test uses its
 * own term, so the tests do not depend on each other. Kept apart from the API specs, as ui-flow.spec.ts:
 * a back-office login takes a licence seat.
 */

type GraphqlOperation = {operationName?: string; variables?: {properties?: Array<{nodeUuid: string; name: string}>; language?: string}};

const replaceOperation = (body: GraphqlOperation | GraphqlOperation[]): GraphqlOperation | undefined =>
    ([] as GraphqlOperation[]).concat(body).find(op => op?.operationName === 'ReplaceInNodesMutation');

const numbers = (count: number) => Array.from({length: count}, (_, index) => String(index + 1).padStart(2, '0'));

describe('Search and replace - jContent replaces the selected rows only', () => {
    const siteKey = 'snr-ui-safety';
    const contents = `/sites/${siteKey}/contents`;
    const tree = [`/sites/${siteKey}/home`, contents];
    const wombat = (number: string) => `${contents}/family-a/w-${number}`;
    const quokka = (name: string) => `${contents}/family-b/${name}`;
    const bilby = (number: string) => `${contents}/family-c/b-${number}`;
    const potoroo = (number: string) => `${contents}/family-d/p-${number}`;
    const potorooKinds = `${contents}/family-d/a-kinds`;
    const potorooNamed = `${contents}/family-d/a-potoroo-named`;
    const admin: TestUser = {username: 'snr-ui-safety-admin', password: 'snrAdmin1234'};

    const text = (name: string, en: string, fr: string, type = 'jnt:text') => ({
        name, primaryNodeType: type, properties: [{name: 'text', language: 'en', value: en}, {name: 'text', language: 'fr', value: fr}]
    });

    before(() => {
        installTestDefinitions();
        createTestSite(siteKey);
        // No system name holds a term, so each item gives one row per text field
        addNodeTree(contents, {
            name: 'family-a', type: 'jnt:contentFolder',
            children: numbers(30).map(number => text(`w-${number}`, `Wombat ${number}`, `Wombat fr ${number}`))
        });
        addNodeTree(contents, {
            name: 'family-b', type: 'jnt:contentFolder',
            children: [
                text('text-1', 'Quokka text 1', 'Quokka texte 1'),
                text('text-2', 'Quokka text 2', 'Quokka texte 2'),
                text('rich-1', '<p>Quokka rich 1</p>', '<p>Quokka riche 1</p>', 'jnt:bigText'),
                text('rich-2', '<p>Quokka rich 2</p>', '<p>Quokka riche 2</p>', 'jnt:bigText')
            ]
        });
        addNodeTree(contents, {
            name: 'family-c', type: 'jnt:contentFolder',
            children: ['1', '2', '3'].map(number => text(`b-${number}`, `Bilby en ${number}`, `Bilby fr ${number}`))
        });
        // The names that start with "a-" sort first: their rows, that cannot be replaced, are on the first page
        addNodeTree(contents, {
            name: 'family-d', type: 'jnt:contentFolder',
            children: [
                text('a-potoroo-named', 'Found by its system name', 'Trouvé par son nom'),
                ...numbers(26).map(number => text(`p-${number}`, `Potoroo ${number}`, `Potoroo fr ${number}`))
            ]
        });
        uuidOf(potorooNamed).then(namedUuid => addNodeTree(`${contents}/family-d`, {
            name: 'a-kinds', type: ALL_KINDS_TYPE,
            props: [
                {name: 'smallText', language: 'en', value: 'Potoroo small'},
                {name: 'smallText', language: 'fr', value: 'Potoroo petit'},
                {name: 'areaText', value: 'Potoroo area'},
                {name: 'choiceText', value: 'potoroo'},
                {name: 'constrainedText', value: 'code-potoroo'},
                {name: 'pickedText', value: 'potoroo'},
                {name: 'colorText', value: 'potoroo'},
                {name: 'weakReference', value: namedUuid, type: 'WEAKREFERENCE'}
            ]
        }));
        createTestUser(admin, `/sites/${siteKey}`, ['site-administrator']);
        publishAll(`/sites/${siteKey}`, tree);
    });

    beforeEach(() => {
        cy.intercept('POST', '**/modules/graphql', req => {
            if (replaceOperation(req.body)) {
                req.alias = 'replace';
            }
        });
    });

    // A back-office login holds a licence seat until its session expires (60 min): sign out.
    afterEach(() => cy.logout());

    after(() => {
        deleteUser(admin.username);
        deleteTestSite(siteKey);
        uninstallTestDefinitions();
    });

    const search = (term: string) => {
        cy.login(admin.username, admin.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get('input[placeholder="Enter text to search for..."]').should('be.visible').type(`${term}{enter}`);
    };

    // Clicks as an editor does: no force, so a control that cannot be clicked fails the test
    const tick = (rowText: string) => cy.contains('table tbody tr', rowText).find('input[type=checkbox]').click();

    const showRowsPerPage = (count: number) => {
        cy.get('table').next().find('[data-testid="pagination-dropdown-items-per-page"] [role=listbox]').click();
        cy.contains('.moonstone-menuItem', new RegExp(`^${count}$`)).click();
        cy.get('table').next().find('[data-testid="pagination-dropdown-items-per-page"] [role=listbox]').should('have.attr', 'aria-label', String(count));
    };

    const replaceWith = (selected: string, replacement: string) => {
        cy.get('[data-snr-role="selected-count"]').should('have.text', selected);
        cy.get('[data-snr-role="replace"]').click();
        cy.get('input[placeholder="Enter replacement text..."]').type(replacement);
        cy.get('[data-snr-role="preview"]').click();
        cy.get('[data-snr-role="run-replace"]').should('be.enabled').click();
        cy.contains('Replace completed successfully!').should('be.visible');
    };

    /** The request the app sent names exactly these pairs, in this language. */
    const expectSentPairs = (language: string, pairs: Array<[string, string]>) => {
        const expected: string[] = [];
        pairs.forEach(([path, name]) => uuidOf(path).then(uuid => expected.push(`${uuid} ${name}`)));
        cy.wait('@replace').its('request.body').then(body => {
            const operation = replaceOperation(body)!;
            expect(operation.variables?.language, 'language').to.eq(language);
            const sent = (operation.variables?.properties || []).map(property => `${property.nodeUuid} ${property.name}`);
            expect(sent.sort(), 'the pairs the app sent').to.deep.eq(expected.sort());
        });
    };

    it('replaces the rows selected on two pages and after a change of sort, and no other row', () => {
        snapshot(tree).then((before: Snapshot) => {
            search('wombat');
            cy.get('table tbody tr').should('have.length', 30);
            showRowsPerPage(25);
            cy.get('table tbody tr').should('have.length', 25);
            tick('Wombat 03');
            tick('Wombat 07');
            cy.get('table').next().find('[data-testid="pagination-button-next-page"]').click();
            cy.get('table tbody tr').should('have.length', 5);
            tick('Wombat 28');
            cy.get('[data-snr-role="selected-count"]').should('have.text', '3 selected');
            // A sort keeps the selection and goes back to the first page
            cy.contains('table thead th', 'Name').click();
            cy.contains('table thead th', 'Name').should('have.attr', 'aria-sort', 'descending');
            cy.get('table tbody tr').first().should('contain.text', 'Wombat 30');
            cy.contains('table tbody tr', 'Wombat 28').find('input[type=checkbox]').should('be.checked');
            cy.contains('table tbody tr', 'Wombat 27').find('input[type=checkbox]').should('not.be.checked');
            tick('Wombat 12');
            replaceWith('4 selected', 'Numbat');
            expectSentPairs('en', ['03', '07', '28', '12'].map(number => [wombat(number), 'text']));
            snapshot(tree).then(after => expectChanges(before, after, {
                [edited('en', wombat('03'), 'text')]: 'Numbat 03',
                [edited('en', wombat('07'), 'text')]: 'Numbat 07',
                [edited('en', wombat('12'), 'text')]: 'Numbat 12',
                [edited('en', wombat('28'), 'text')]: 'Numbat 28'
            }, ['03', '07', '12', '28'].map(wombat)));
        });
    });

    it('keeps the selection when a filter changes, drops it at the next search, and replaces only the row selected after it', () => {
        snapshot(tree).then((before: Snapshot) => {
            search('quokka');
            cy.get('table tbody tr').should('have.length', 4);
            tick('Quokka text 1');
            cy.get('[data-snr-role="selected-count"]').should('have.text', '1 selected');
            cy.get('[data-snr-role="filter-bar"] [data-filter="contentType"]').contains('button', 'Content type').click();
            cy.get('[role=dialog][data-filter="contentType"]').within(() => {
                cy.get('input[value="jnt:bigText"]').check();
                cy.contains('button', 'Close').click();
            });
            // The filter waits for the next search: the rows and the selection stay
            cy.get('table tbody tr').should('have.length', 4);
            cy.get('table tbody input[type=checkbox]:checked').should('have.length', 1);
            cy.get('[data-snr-role="search"]').click();
            cy.get('table tbody tr').should('have.length', 2);
            cy.get('[data-snr-role="replace"]').should('be.disabled');
            cy.get('[data-snr-role="selected-count"]').should('not.exist');
            tick('Quokka rich 2');
            replaceWith('1 selected', 'Numbat');
            expectSentPairs('en', [[quokka('rich-2'), 'text']]);
            snapshot(tree).then(after => expectChanges(before, after, {
                [edited('en', quokka('rich-2'), 'text')]: '<p>Numbat rich 2</p>'
            }, [quokka('rich-2')]));
        });
    });

    it('drops the selection when the language changes, and replaces in the language searched only', () => {
        snapshot(tree).then((before: Snapshot) => {
            search('bilby');
            cy.get('table tbody tr').should('have.length', 3);
            tick('Bilby en 1');
            tick('Bilby en 2');
            cy.get('[data-snr-role="selected-count"]').should('have.text', '2 selected');
            cy.get('[aria-label="Content language"]').click();
            cy.contains('.moonstone-menuItem', 'French (fr)').click();
            cy.get('[aria-label="Content language"]').should('contain.text', '(fr)');
            cy.contains('table tbody tr', 'Bilby fr 1').should('be.visible');
            cy.get('[data-snr-role="replace"]').should('be.disabled');
            cy.get('[data-snr-role="selected-count"]').should('not.exist');
            tick('Bilby fr 3');
            replaceWith('1 selected', 'Numbat');
            expectSentPairs('fr', [[bilby('3'), 'text']]);
            snapshot(tree).then(after => expectChanges(before, after, {
                [edited('fr', bilby('3'), 'text')]: 'Numbat fr 3'
            }, [bilby('3')]));
        });
    });

    it('selects with the header the rows of the page that can be replaced only, and replaces those', () => {
        const firstPage = numbers(17);
        snapshot(tree).then((before: Snapshot) => {
            search('potoroo');
            // 26 texts, 2 text fields of a-kinds, 6 places a replacement never changes
            cy.get('table tbody tr').should('have.length', 34);
            showRowsPerPage(25);
            cy.get('table tbody tr[data-snr-replaceable="false"]').should('have.length', 6).each($row => {
                cy.wrap($row).find('input[type=checkbox]').should('have.css', 'pointer-events', 'none');
            });
            cy.contains('table tbody tr', 'potoroo-named').should('have.attr', 'data-snr-replaceable', 'false');
            // A click on a row that cannot be replaced selects nothing
            cy.contains('table tbody tr[data-snr-replaceable="false"]', 'code-potoroo').find('td').last().prev().click();
            cy.get('[data-snr-role="replace"]').should('be.disabled');
            cy.get('table thead input[type=checkbox]').click();
            cy.get('[data-snr-role="selected-count"]').should('have.text', `${firstPage.length + 2} selected`);
            cy.get('table tbody tr[data-snr-replaceable="false"] input[type=checkbox]:checked').should('not.exist');
            // The header is checked once every row that can be replaced is: a second click clears the page
            cy.get('table thead input[type=checkbox]').should('be.checked').click();
            cy.get('[data-snr-role="selected-count"]').should('not.exist');
            cy.get('table tbody input[type=checkbox]:checked').should('not.exist');
            cy.get('table thead input[type=checkbox]').should('not.be.checked').click();
            cy.get('[data-snr-role="selected-count"]').should('have.text', `${firstPage.length + 2} selected`);
            // The rows of the next page stay unselected
            cy.get('table').next().find('[data-testid="pagination-button-next-page"]').click();
            cy.get('table tbody tr').should('have.length', 9);
            cy.get('table tbody input[type=checkbox]:checked').should('not.exist');
            replaceWith(`${firstPage.length + 2} selected`, 'Numbat');
            expectSentPairs('en', [
                [potorooKinds, 'smallText'],
                [potorooKinds, 'areaText'],
                ...firstPage.map(number => [potoroo(number), 'text'] as [string, string])
            ]);
            snapshot(tree).then(after => expectChanges(before, after, {
                [edited('en', potorooKinds, 'smallText')]: 'Numbat small',
                [edited('en', potorooKinds, 'areaText')]: 'Numbat area',
                [edited('fr', potorooKinds, 'areaText')]: 'Numbat area',
                ...Object.fromEntries(firstPage.map(number => [edited('en', potoroo(number), 'text'), `Numbat ${number}`]))
            }, [potorooKinds, ...firstPage.map(potoroo)]));
        });
    });
});
