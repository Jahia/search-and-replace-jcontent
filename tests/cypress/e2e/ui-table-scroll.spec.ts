import {deleteUser, publishAndWaitJobEnding} from '@jahia/cypress';
import {TestUser, addNodeTree, asRoot, createTestSite, createTestUser, deleteTestSite, gqlOk} from '../support/snr';
import {waitForPublications} from '../support/snapshot';
import {clickWithPointer, movePointerAway, movePointerOver} from '../support/pointer';
import {numbers, pagination, resultsBox, showColumns} from '../support/ui';

describe('Search and replace - the results table scrolls sideways and keeps a minimum width for each column', () => {
    const siteKey = 'snr-ui-table-scroll';
    const folder = `/sites/${siteKey}/contents/middle-earth-halls-under-the-lonely-mountain`;
    const admin: TestUser = {username: 'snr-ui-table-scroll-admin', password: 'snrAdmin1234'};
    const frenchAdmin: TestUser = {username: 'snr-ui-table-scroll-fr', password: 'snrAdmin1234'};

    // The width of each column that searchAs shows in px, padding included, under which it never goes
    const MINIMUMS: Record<'en' | 'fr', Array<[string, number]>> = {
        en: [['Name', 168], ['Property', 120], ['Internationalized', 168], ['Content Type', 160], ['Path', 280], ['Lock', 144], ['Work in progress', 168], ['Match', 260]],
        fr: [['Nom', 168], ['Propriété', 120], ['Internationalisé', 168], ['Type de contenu', 160], ['Chemin', 280], ['Verrouillage', 160], ['Travail en cours', 168], ['Correspondance', 260]]
    };
    // Created and Modified, hidden by default
    const DATES: Array<[string, number]> = [['Created', 140], ['Modified', 140]];
    // Columns whose values show whole at their minimum, and whose headers show whole with their sort arrow
    const SHORT_COLUMNS = {
        en: ['Property', 'Internationalized', 'Content Type', 'Lock', 'Work in progress', 'Created', 'Modified'],
        fr: ['Propriété', 'Internationalisé', 'Type de contenu', 'Verrouillage', 'Travail en cours', 'Créé', 'Modifié']
    };

    // 30 items, so a page of 25 rows leaves a second page; the last one is marked for deletion
    before(() => {
        createTestSite(siteKey);
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'middle-earth-halls-under-the-lonely-mountain', type: 'jnt:contentFolder',
            children: numbers(30).map(number => ({
                name: `hall-${number}`, primaryNodeType: 'jnt:text',
                properties: [
                    {name: 'text', language: 'en', value: `Hall ${number} of the dwarves under the Lonely Mountain, carved by Durin's folk`},
                    {name: 'text', language: 'fr', value: `Salle ${number} des nains sous le Mont Solitaire, creusée par le peuple de Durin`}
                ]
            }))
        });
        publishAndWaitJobEnding(`/sites/${siteKey}`, ['en', 'fr']);
        waitForPublications();
        gqlOk(asRoot(), `mutation Mark { jcr { mutateNode(pathOrId: "${folder}/hall-30") { markForDeletion(comment: "snr") } } }`);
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

    // Lock and Work in progress are hidden by default: each search shows them, so the widths below count them
    const searchAs = (user: TestUser, placeholder: string, stateColumns: string[]) => {
        cy.login(user.username, user.password);
        cy.visit(`/jahia/jcontent/${siteKey}/en/apps/SearchAndReplaceAction`);
        cy.get(`input[placeholder="${placeholder}"]`).should('be.visible').type('dwarves{enter}');
        cy.get('table tbody tr').should('have.length', 30);
        showColumns(...stateColumns);
    };

    const searchInEnglish = () => searchAs(admin, 'Enter text to search for...', ['Lock', 'Work in progress']);
    const searchInFrench = () => searchAs(frenchAdmin, 'Entrez le texte à rechercher...', ['Verrouillage', 'Travail en cours']);

    const openSidePanelOnFirstRow = () => {
        cy.get('table tbody tr').first().find('[data-snr-role="open-in-side-panel"]').then(clickWithPointer);
        cy.get('[data-sel-role="side-panel"]').should('be.visible').and('contain.text', 'hall-01');
        movePointerAway();
    };

    const width = (element: Element) => element.getBoundingClientRect().width;
    // A part of a cell that ellipsis or overflow cuts is narrower than its content
    const isCut = (cell: Element) => [cell, ...cell.querySelectorAll('*')].some(part => part.clientWidth > 0 && part.scrollWidth > part.clientWidth);

    // Every column at its minimum or wider, the short ones whole, and only the box of the table scrolls sideways.
    // One assertion lists every cell out of bounds: an assertion per cell made CI take minutes per window.
    const expectColumnsAtLeastTheirMinimum = (language: 'en' | 'fr', label: string, shownToo: Array<[string, number]> = []) => {
        cy.get('table').should($table => {
            const headers = [...$table.find('thead th')];
            const names = headers.map(header => header.textContent?.trim());
            const rows = [...$table.find('tbody tr')];
            const problems: string[] = [];
            [...MINIMUMS[language], ...shownToo].forEach(([name, minimum]) => {
                const index = names.indexOf(name);
                if (index < 0) {
                    problems.push(`${name}: no header`);
                    return;
                }

                const headerWidth = width(headers[index]);
                if (headerWidth < minimum - 0.5) {
                    problems.push(`${name}: ${headerWidth} px, under ${minimum} px`);
                }

                rows.forEach((row, rowIndex) => {
                    const cellWidth = width(row.children[index]);
                    if (Math.abs(cellWidth - headerWidth) > 0.5) {
                        problems.push(`${name} of row ${rowIndex + 1}: ${cellWidth} px, not ${headerWidth} px as its header`);
                    }
                });
                if (SHORT_COLUMNS[language].includes(name)) {
                    if (isCut(headers[index])) {
                        problems.push(`the header ${name} is cut`);
                    }

                    rows.forEach((row, rowIndex) => {
                        if (isCut(row.children[index])) {
                            problems.push(`${name} of row ${rowIndex + 1} is cut`);
                        }
                    });
                }
            });
            expect(problems, `columns at their minimum at ${label}`).to.deep.equal([]);
        });
    };

    const expectOnlyTheTableScrolls = (label: string) => {
        resultsBox().should($box => {
            expect($box[0].scrollWidth, `the table scrolls at ${label}`).to.be.greaterThan($box[0].clientWidth);
            const doc = $box[0].ownerDocument;
            const area = doc.querySelector('.moonstone-layoutContent') as HTMLElement;
            expect(area.scrollWidth, `the page does not scroll at ${label}`).to.be.at.most(area.clientWidth);
            expect(doc.documentElement.scrollWidth, `the window does not scroll at ${label}`).to.be.at.most(doc.documentElement.clientWidth);
        });
    };

    // The header and the rows scroll together: each header cell stays above the cells of its column
    const expectHeaderAboveItsColumns = (label: string) => {
        cy.get('table').should($table => {
            const headers = [...$table.find('thead th')];
            const firstRow = $table.find('tbody tr')[0];
            headers.forEach((header, index) => {
                expect(firstRow.children[index].getBoundingClientRect().left, `column ${index + 1} at ${label}`).to.be.closeTo(header.getBoundingClientRect().left, 0.5);
            });
        });
    };

    // The eye and the three dots stay at the right edge of the box while the rest scrolls, as long as the box
    // still shows the widest column (Path, 280 px) beside them; a narrower box scrolls them with the rest
    const expectActionsAtTheRightEdge = (label: string) => {
        resultsBox().should($box => {
            const inner = $box[0].getBoundingClientRect().left + $box[0].clientLeft + $box[0].clientWidth;
            const pinned = $box[0].getBoundingClientRect().width >= 92 + 280;
            [$box.find('thead tr')[0], $box.find('tbody tr')[0]].forEach((row, index) => {
                const right = (row.lastElementChild as HTMLElement).getBoundingClientRect().right;
                const name = `the actions of ${index === 0 ? 'the header' : 'the first row'} at ${label}`;
                if (pinned) {
                    expect(right, `${name}, pinned`).to.be.closeTo(inner, 0.5);
                } else {
                    expect(right, `${name}, scrolled with the rest`).to.be.greaterThan(inner + 1);
                }
            });
        });
    };

    const checkWindow = (language: 'en' | 'fr', windowWidth: number, panel: 'closed' | 'open') => {
        const label = `${windowWidth} px, side panel ${panel}, ${language}`;
        cy.viewport(windowWidth, 900);
        resultsBox().scrollTo('topLeft');
        expectActionsAtTheRightEdge(label);
        expectColumnsAtLeastTheirMinimum(language, label);
        expectOnlyTheTableScrolls(label);
        resultsBox().scrollTo('topRight');
        expectHeaderAboveItsColumns(label);
    };

    it('keeps every column at its minimum in a window 880 px wide, and scrolls the table, not the page, with the side panel closed and open', () => {
        searchInEnglish();
        checkWindow('en', 880, 'closed');
        openSidePanelOnFirstRow();
        checkWindow('en', 880, 'open');
        // Beside the panel, the results keep half of the row
        cy.get('section[aria-labelledby="snr-results-heading"]').should($card => {
            const panel = $card[0].ownerDocument.querySelector('[data-sel-role="side-panel"]') as HTMLElement;
            expect(width($card[0]), 'the results beside the panel').to.be.closeTo(width(panel), 1);
            expect($card[0].getBoundingClientRect().right, 'the results at the left of the panel').to.be.at.most(panel.getBoundingClientRect().left);
        });
        cy.get('[data-sel-role="side-panel-close"]').should('be.visible');
    });

    it('keeps every column at its minimum in French in a window 880 px wide, with the side panel closed and open', () => {
        searchInFrench();
        checkWindow('fr', 880, 'closed');
        openSidePanelOnFirstRow();
        checkWindow('fr', 880, 'open');
        cy.get('table tbody [data-snr-status="MARKED_FOR_DELETION"] [data-snr-role="publication-status-details"]')
            .invoke('text').should('match', /^Marqué pour suppression par root le /);
    });

    it('keeps every column at its minimum at 1280 and 1600 px, with the side panel closed and open', () => {
        // The search runs in a window 1440 px wide, where the box scrolls from its first paint
        searchInEnglish();
        expectActionsAtTheRightEdge('1440 px, as the results show');
        checkWindow('en', 1600, 'closed');
        checkWindow('en', 1280, 'closed');
        openSidePanelOnFirstRow();
        checkWindow('en', 1600, 'open');
        checkWindow('en', 1280, 'open');
    });

    // With the default columns, the table needs a box of 1608 px in English: more than a window 1920 px wide gives it
    it('shows the table without a scrollbar in a window wide enough, with the columns growing to fill the width', () => {
        searchInEnglish();
        cy.viewport(2560, 900);
        resultsBox().should($box => {
            expect($box[0].scrollWidth, 'no scrollbar').to.eq($box[0].clientWidth);
            const table = $box.find('table')[0];
            const total = [...table.querySelectorAll('thead th')].reduce((sum, header) => sum + width(header), 0);
            expect(total, 'the columns fill the width').to.be.closeTo($box[0].clientWidth, 1);
        });
        cy.get('table').should($table => {
            const headers = [...$table.find('thead th')];
            ['Name', 'Path', 'Match'].forEach(name => {
                const minimum = MINIMUMS.en.find(([column]) => column === name)?.[1] as number;
                expect(width(headers.find(header => header.textContent?.trim() === name) as HTMLElement), `${name} grows`).to.be.greaterThan(minimum);
            });
        });
        // The header sticks to the top of the page as the page scrolls
        cy.get('.moonstone-layoutContent').scrollTo(0, 900);
        cy.get('table thead').should($head => {
            const area = $head[0].ownerDocument.querySelector('.moonstone-layoutContent') as HTMLElement;
            const top = area.getBoundingClientRect().top + parseFloat(getComputedStyle(area).paddingTop);
            expect($head[0].getBoundingClientRect().top, 'the header at the top of the page').to.be.closeTo(top, 1);
        });
    });

    // The default columns need a box of 1608 px, which a window 2200 px wide gives; Created and Modified add 280 px
    it('counts only the shown columns in the width the table needs before it scrolls', () => {
        searchInEnglish();
        cy.viewport(2200, 900);
        resultsBox().should($box => {
            expect($box[0].getBoundingClientRect().width, 'the box').to.be.within(1608, 1608 + 280);
            expect($box[0].scrollWidth, 'no scrollbar with the default columns').to.eq($box[0].clientWidth);
        });
        showColumns('Created', 'Modified');
        resultsBox().scrollTo('topLeft');
        expectColumnsAtLeastTheirMinimum('en', '2200 px, with Created and Modified', DATES);
        expectOnlyTheTableScrolls('2200 px, with Created and Modified');
    });

    it('sorts, selects, opens the row menu and the side panel, pages, and keeps its header in view while the table is scrolled', () => {
        searchInEnglish();
        cy.viewport(880, 900);
        resultsBox().scrollTo('topRight');
        resultsBox().should($box => expect($box[0].scrollLeft, 'scrolled').to.be.greaterThan(0));

        cy.contains('table thead th', 'Path').click();
        cy.contains('table thead th', 'Path').should('have.attr', 'aria-sort', 'ascending');
        cy.contains('table thead th', 'Path').click();
        cy.contains('table thead th', 'Path').should('have.attr', 'aria-sort', 'descending');
        cy.get('table tbody tr').first().should('contain.text', 'hall-30');

        // The eye and the three dots stay at the right edge of the box
        // The pointer goes to the Path cell, which the click on its header keeps in view: the middle of the row may be out of the box
        cy.get('table tbody tr').eq(1).find('[data-snr-column="path"]').then(movePointerOver);
        cy.get('table tbody tr').eq(1).find('[data-snr-role="open-in-side-panel"]').should('be.visible').then($eye => {
            const box = $eye.closest('[data-snr-role="results-scroll-box"]')[0];
            const cell = $eye.closest('td')[0].getBoundingClientRect();
            // The inner edge of the box, left of its vertical scrollbar
            const edge = box.getBoundingClientRect().left + box.clientLeft + box.clientWidth;
            expect(cell.right, 'the actions at the right edge of the box').to.be.closeTo(edge, 1);
        });
        cy.get('table tbody tr').eq(1).find('[data-snr-role="row-actions"]').click();
        cy.get('#menuHolder .moonstone-menuItem[data-sel-role="searchAndReplaceOpenInSidePanel"]').should('be.visible').click();
        cy.get('[data-sel-role="side-panel"]').should('contain.text', 'hall-29');
        cy.get('table tbody tr').eq(1).should('have.attr', 'data-snr-previewed', 'true');
        cy.get('[data-sel-role="side-panel-close"]').click();
        cy.get('[data-sel-role="side-panel"]').should('not.exist');

        cy.get('table tbody tr').eq(2).find('input[type=checkbox]').click();
        cy.get('table tbody tr').eq(2).find('input[type=checkbox]').should('be.checked');
        cy.get('[data-snr-role="selected-count"]').should('contain.text', '1');

        // The header stays at the top of the box as its rows scroll
        resultsBox().scrollTo(0, 400);
        cy.get('table thead').should($head => {
            const box = $head.closest('[data-snr-role="results-scroll-box"]')[0];
            expect(box.scrollTop, 'the rows scrolled').to.be.greaterThan(0);
            expect($head[0].getBoundingClientRect().top, 'the header at the top of the box').to.be.closeTo(box.getBoundingClientRect().top, 1);
        });

        pagination().find('[data-testid="pagination-dropdown-items-per-page"] [role=listbox]').click();
        cy.contains('.moonstone-menuItem', /^25$/).click();
        pagination().find('[data-testid="pagination-button-next-page"]').click();
        pagination().find('[data-testid="pagination-total-items"]').should('contain.text', '26-30');
        cy.get('table tbody tr').should('have.length', 5);
        expectOnlyTheTableScrolls('page 2');
    });
});
