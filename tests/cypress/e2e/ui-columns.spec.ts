import {deleteUser} from '@jahia/cypress';
import {TestUser, addNodeTree, createTestSite, createTestUser, deleteTestSite} from '../support/snr';
import {clickWithPointer, movePointerAway, movePointerOver, wheelSideways} from '../support/pointer';
import {columnChooser, columnItem, resultsBox} from '../support/ui';

describe('Search and replace - the editor chooses the columns of the results, and the Path column shows the end of each path', () => {
    const siteKey = 'snr-ui-columns';
    const admin: TestUser = {username: 'snr-ui-columns-admin', password: 'snrAdmin1234'};
    const frenchAdmin: TestUser = {username: 'snr-ui-columns-fr', password: 'snrAdmin1234'};
    const deepFolder = `/sites/${siteKey}/contents/middle-earth/chronicles-of-the-third-age/the-war-of-the-ring/news-from-the-shire-and-beyond`;
    const deepPath = `${deepFolder}/the-ring-returns-to-the-shire-after-many-long-years`;
    const shortPath = `/sites/${siteKey}/contents/short-item`;
    const text = (name: string) => ({name, primaryNodeType: 'jnt:text', properties: [
        {name: 'text', language: 'en', value: `Quokka ${name}`},
        {name: 'text', language: 'fr', value: `Quokka ${name} fr`}
    ]});
    const folder = (name: string, children: Array<Record<string, unknown>>) => ({name, primaryNodeType: 'jnt:contentFolder', children});

    const DEFAULT_HEADERS = ['', 'Name', 'Content Type', 'Path', 'Property', 'Internationalized', 'Match', ''];
    const MENU = [
        ['Name', 'true', 'true'], ['Content Type', 'true', 'false'], ['Path', 'true', 'false'],
        ['Property', 'true', 'false'], ['Internationalized', 'true', 'false'], ['Lock', 'false', 'false'], ['Work in progress', 'false', 'false'],
        ['Created', 'false', 'false'], ['Modified', 'false', 'false'], ['Match', 'true', 'true']
    ];

    before(() => {
        createTestSite(siteKey);
        addNodeTree(`/sites/${siteKey}/contents`, {name: 'short-item', type: 'jnt:text', props: text('short').properties});
        addNodeTree(`/sites/${siteKey}/contents`, {name: 'middle-earth', type: 'jnt:contentFolder', children: [
            folder('chronicles-of-the-third-age', [folder('the-war-of-the-ring', [folder('news-from-the-shire-and-beyond', [
                text('the-ring-returns-to-the-shire-after-many-long-years')
            ])])])
        ]});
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

    const ENGLISH = 'Enter text to search for...';
    const FRENCH = 'Entrez le texte à rechercher...';
    const visitAs = (user: TestUser) => {
        cy.login(user.username, user.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
    };

    const searchQuokka = (placeholder: string) => {
        cy.get(`input[placeholder="${placeholder}"]`).should('be.visible').clear().type('quokka{enter}');
        cy.get('table tbody tr').should('have.length', 2);
    };

    const expectHeaders = (headers: string[]) =>
        cy.get('table thead th').should($headers => expect([...$headers].map(header => header.textContent?.trim())).to.deep.eq(headers));

    // Each item of the Columns menu: [label, checked, disabled]
    const expectMenu = (items: string[][]) => cy.get('[data-snr-role="column-menu"] [role="menuitemcheckbox"]').should($items => {
        expect([...$items].map(item => [item.querySelector('.moonstone-typography')?.textContent?.trim() ?? item.textContent, item.getAttribute('aria-checked'),
            item.getAttribute('aria-disabled')])).to.deep.eq(items);
    });

    it('shows every column but Lock, Work in progress, Created and Modified by default, and lists every column in the Columns menu, Name and Match always shown', () => {
        visitAs(admin);
        searchQuokka(ENGLISH);
        expectHeaders(DEFAULT_HEADERS);
        columnChooser().should('have.text', 'Columns').and('have.attr', 'aria-expanded', 'false').click();
        columnChooser().should('have.attr', 'aria-expanded', 'true');
        cy.get('[data-snr-role="column-menu"]').should('be.visible').and('have.attr', 'role', 'menu').and('have.attr', 'aria-label', 'Columns');
        expectMenu(MENU);
        // Each item shows Moonstone's Checkbox, checked as the item
        cy.get('[data-snr-role="column-menu"] [role="menuitemcheckbox"]').should($items => {
            [...$items].forEach(item => {
                const checkbox = item.querySelector<HTMLInputElement>('input[type=checkbox]');
                expect(checkbox?.checked, item.textContent ?? '').to.eq(item.getAttribute('aria-checked') === 'true');
            });
        });
        columnItem('Name').should('contain.text', 'Always shown');
        columnItem('Match').should('contain.text', 'Always shown');
        // A column that is always shown does not respond
        columnItem('Name').click();
        expectHeaders(DEFAULT_HEADERS);
    });

    it('hides and shows columns with the mouse and the keyboard, and keeps the choice at the next search and after a reload', () => {
        const chosen = ['', 'Name', 'Path', 'Internationalized', 'Modified', 'Match', ''];
        visitAs(admin);
        searchQuokka(ENGLISH);
        columnChooser().click();
        // The menu opens on the first column the editor can hide
        cy.focused().should('have.attr', 'data-snr-column', 'nodeTypeLabel');
        cy.focused().type(' ');
        columnItem('Content Type').should('have.attr', 'aria-checked', 'false');
        cy.focused().type('{enter}');
        columnItem('Content Type').should('have.attr', 'aria-checked', 'true');
        cy.focused().type(' ');
        columnItem('Content Type').should('have.attr', 'aria-checked', 'false');
        columnItem('Property').click();
        columnItem('Modified').click();
        // The menu stays open while the editor chooses
        expectHeaders(chosen);
        cy.focused().type('{esc}');
        cy.get('[data-snr-role="column-menu"]').should('not.exist');
        columnChooser().should('have.focus').and('have.attr', 'aria-expanded', 'false');

        cy.get('input[placeholder="Enter text to search for..."]').clear().type('wombat{enter}');
        cy.get('[data-snr-role="results-scroll-box"]').should('not.exist');
        searchQuokka(ENGLISH);
        expectHeaders(chosen);

        cy.reload();
        searchQuokka(ENGLISH);
        expectHeaders(chosen);
        // A click outside, on the overlay of the menu, closes it: at its centre, over the results, as jContent's navigation
        // covers its top-left corner
        columnChooser().click();
        expectMenu(MENU.map(([label, checked, disabled]) => [label, ['Content Type', 'Property'].includes(label) ? 'false' : label === 'Modified' ? 'true' : checked, disabled]));
        cy.get('.moonstone-menu_overlay').click('center');
        cy.get('[data-snr-role="column-menu"]').should('not.exist');
    });

    it('goes back to the order by name when the editor hides the column that sorts the rows', () => {
        visitAs(admin);
        searchQuokka(ENGLISH);
        cy.get('table tbody tr').first().should('contain.text', 'Quokka short');
        cy.contains('table thead th', 'Path').click();
        cy.contains('table thead th', 'Path').should('have.attr', 'aria-sort', 'ascending');
        cy.get('table tbody tr').first().should('contain.text', 'the-ring-returns');
        columnChooser().click();
        columnItem('Path').click();
        cy.contains('table thead th', 'Name').should('have.attr', 'aria-sort', 'ascending');
        cy.get('table tbody tr').first().should('contain.text', 'Quokka short');
        // The name is in the regular weight of the body text
        cy.get('table tbody td[data-snr-column="displayName"] [title]').first().should($name => {
            expect(getComputedStyle($name[0]).fontWeight, 'name weight').to.eq('400');
        });
    });

    const pathCell = (path: string) => cy.contains('table tbody tr', path).find('td[data-snr-column="path"]');
    const rectOf = (node: Text, start: number, end: number) => {
        const range = node.ownerDocument.createRange();
        range.setStart(node, start);
        range.setEnd(node, end);
        return range.getBoundingClientRect();
    };
    // The visible part of a Path cell: its box, inside its padding
    const innerOf = (cell: HTMLElement) => {
        const box = cell.getBoundingClientRect();
        const style = getComputedStyle(cell);
        return {left: box.left + parseFloat(style.paddingLeft), right: box.right - parseFloat(style.paddingRight)};
    };
    // Whether the first and the last ten characters of the path show in its cell. Scrolled to its start, the path reaches the
    // left edge of the cell, over its padding, within a pixel: Chrome scrolls by whole pixels
    const endsShown = (cell: HTMLElement) => {
        const node = cell.querySelector('span')?.firstChild as Text;
        const box = cell.getBoundingClientRect();
        const isShown = (rect: DOMRect) => rect.left >= box.left - 1 && rect.right <= box.right + 1;
        return {start: isShown(rectOf(node, 0, 10)), end: isShown(rectOf(node, node.length - 10, node.length))};
    };

    // One assertion per window: the Path column at 280 px or wider, the end of the deep path shown and its start hidden,
    // the short path whole from the left edge of its cell, and each full path in the tooltip of its cell
    const expectPathCells = (label: string) => cy.get('table').should($table => {
        const problems: string[] = [];
        const header = [...$table.find('thead th')].find(th => th.textContent?.trim() === 'Path' || th.textContent?.trim() === 'Chemin') as HTMLElement;
        if (header.getBoundingClientRect().width < 279.5) {
            problems.push(`Path is ${header.getBoundingClientRect().width} px wide`);
        }

        [...$table.find('tbody td[data-snr-column="path"]')].forEach(cell => {
            const path = cell.textContent as string;
            const shown = endsShown(cell);
            const node = cell.querySelector('span')?.firstChild as Text;
            if (cell.querySelector('[title]')?.getAttribute('title') !== path) {
                problems.push(`no tooltip with the path ${path}`);
            }

            if (path === deepPath && (shown.start || !shown.end)) {
                problems.push(`the deep path shows its start ${shown.start} and its end ${shown.end}`);
            }

            if (path === shortPath && (!shown.start || !shown.end || Math.abs(rectOf(node, 0, 1).left - innerOf(cell).left) > 1)) {
                problems.push(`the short path is not whole from the left edge: ${JSON.stringify(shown)}`);
            }
        });
        expect(problems, `the Path cells at ${label}`).to.deep.eq([]);
    });

    // Resolves once the scroll of the cell holds still for five frames, as Chrome scrolls smoothly after a turn of the wheel
    const settled = (cell: HTMLElement) => new Cypress.Promise<void>(resolve => {
        const view = cell.ownerDocument.defaultView as Window;
        let last = cell.scrollLeft;
        let still = 0;
        const tick = () => {
            still = cell.scrollLeft === last ? still + 1 : 0;
            last = cell.scrollLeft;
            if (still >= 5) {
                resolve();
            } else {
                view.requestAnimationFrame(tick);
            }
        };
        view.requestAnimationFrame(tick);
    });

    // Turns of 200 px until the start of the path shows, ten at most, each judged once the cell holds still. Four turns of
    // 1000 px did not show the start on the Linux runner of CI. A turn that starts at the end of the cell scrolls the table
    // instead, the cell leaves the pointer, and it shows the end of the path again
    const turnToTheStart = (turnsLeft: number): void => {
        pathCell(deepPath).then($cell => {
            const before = $cell[0].scrollLeft;
            if (endsShown($cell[0]).start || turnsLeft === 0) {
                return;
            }

            wheelSideways($cell, -200);
            pathCell(deepPath).should($moved => expect($moved[0].scrollLeft, 'the cell scrolled with the turn').to.be.lessThan(before));
            pathCell(deepPath).then($moved => settled($moved[0]));
            turnToTheStart(turnsLeft - 1);
        });
    };

    // The cell scrolls on hover: turns of the wheel to the left show the start of the path. Past it, the wheel scrolls the table,
    // as over a Match cell
    const scrollToTheStart = (label: string) => {
        pathCell(deepPath).scrollIntoView().then(movePointerOver);
        pathCell(deepPath).should($cell => expect(getComputedStyle($cell[0]).overflowX, `the cell scrolls on hover at ${label}`).to.eq('auto'));
        turnToTheStart(10);
        pathCell(deepPath).should($cell => {
            expect($cell[0].scrollLeft, `the cell scrolled to the left at ${label}`).to.be.lessThan(0);
            expect(endsShown($cell[0]), `the start of the deep path after the wheel at ${label}`).to.deep.eq({start: true, end: false});
        });
        movePointerAway();
    };

    const openSidePanelOnFirstRow = () => {
        cy.get('table tbody tr').first().find('[data-snr-role="open-in-side-panel"]').then(clickWithPointer);
        cy.get('[data-sel-role="side-panel"]').should('be.visible');
        movePointerAway();
    };

    it('shows the end of a long path in a Path column of 280 px, scrolls the cell to its start on hover, at 880 and 1600 px with the side panel closed and open', () => {
        visitAs(admin);
        searchQuokka(ENGLISH);
        [880, 1600].forEach(windowWidth => {
            cy.viewport(windowWidth, 900);
            pathCell(deepPath).scrollIntoView();
            expectPathCells(`${windowWidth} px, side panel closed`);
        });
        scrollToTheStart('1600 px');
        openSidePanelOnFirstRow();
        [1600, 880].forEach(windowWidth => {
            cy.viewport(windowWidth, 900);
            pathCell(deepPath).scrollIntoView();
            expectPathCells(`${windowWidth} px, side panel open`);
        });
    });

    it('starts a short path at the left edge of a wide Path cell, in a window wide enough for every column', () => {
        visitAs(admin);
        searchQuokka(ENGLISH);
        cy.viewport(2560, 900);
        resultsBox().should('have.attr', 'data-snr-scroll-mode', 'fits');
        expectPathCells('2560 px');
    });

    it('names the Columns menu and its columns in French, and shows the end of a long path in French', () => {
        visitAs(frenchAdmin);
        searchQuokka(FRENCH);
        expectHeaders(['', 'Nom', 'Type de contenu', 'Chemin', 'Propriété', 'Internationalisé', 'Correspondance', '']);
        columnChooser().should('have.text', 'Colonnes').click();
        cy.get('[data-snr-role="column-menu"]').should('have.attr', 'aria-label', 'Colonnes');
        expectMenu([
            ['Nom', 'true', 'true'], ['Type de contenu', 'true', 'false'], ['Chemin', 'true', 'false'],
            ['Propriété', 'true', 'false'], ['Internationalisé', 'true', 'false'], ['Verrouillage', 'false', 'false'], ['Travail en cours', 'false', 'false'],
            ['Créé', 'false', 'false'], ['Modifié', 'false', 'false'], ['Correspondance', 'true', 'true']
        ]);
        columnItem('Nom').should('contain.text', 'Toujours visible');
        cy.focused().type('{esc}');
        cy.viewport(1280, 900);
        pathCell(deepPath).scrollIntoView();
        expectPathCells('1280 px, in French');
    });
});
