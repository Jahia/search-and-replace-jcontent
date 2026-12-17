import {abortAllWorkflows, deleteUser, publishAndWaitJobEnding} from '@jahia/cypress';
import {SEARCH, SearchNode, TestUser, addNodeTree, asRoot, createTestSite, createTestUser, deleteTestSite, gql, gqlOk, matchesOf, readProperty} from '../support/snr';
import {waitForPublications} from '../support/snapshot';
import {showColumns} from '../support/ui';

describe('Search and replace - the lock and work in progress filters and columns, and the Created column', () => {
    const siteKey = 'snr-ui-lock-wip';
    const folder = `/sites/${siteKey}/contents/states`;
    const item = (name: string) => `${folder}/${name}`;
    // An English UI and a French UI; each one locks an item, which the other sees locked by another user
    const admin: TestUser = {username: 'snr-ui-lock-wip-admin', password: 'snrAdmin1234'};
    const frenchAdmin: TestUser = {username: 'snr-ui-lock-wip-fr', password: 'snrAdmin1234'};
    const LOCK = 'mutation Lock($path: String!) { jcr { mutateNode(pathOrId: $path) { lock } } }';
    const WIP = `mutation Wip($path: String!, $status: WipStatus!, $languages: [String]) { jcr { mutateNode(pathOrId: $path) {
        mutateWipInfo(wipInfo: {status: $status, languages: $languages}) } } }`;
    const STATES = `query States($siteKey: String!, $language: String!, $filters: InputSearchAndReplaceSearchFiltersInput) { searchAndReplace {
        searchNodes(siteKey: $siteKey, termToSearch: "quokka", language: $language, filters: $filters) {
            nodes { path created publicationStatus lockStatus lockKind lockOwners workInProgress workInProgressLanguages } } } }`;
    const ITEMS = ['free', 'by-admin', 'by-fr', 'deleted', 'wip-all', 'wip-en', 'wip-fr', 'wip-en-fr'];
    const LATE_ITEMS = ['never', 'workflow'];
    const textOf = (name: string) => [{name: 'text', language: 'en', value: `Quokka ${name}`}, {name: 'text', language: 'fr', value: `Quokka ${name} fr`}];

    type State = {path: string; created: string; publicationStatus: string; lockStatus: string; lockKind: string | null; lockOwners: string[];
        workInProgress: string; workInProgressLanguages: string[]};
    const nameOf = (path: string) => path.split('/').pop() as string;
    // The state of each item that searchNodes returns, by name
    const statesOf = (user: TestUser, language: string, filters?: Record<string, string[]>): Cypress.Chainable<Record<string, State>> =>
        gqlOk(user, STATES, {siteKey, language, filters}).then(data => Object.fromEntries(data.searchAndReplace.searchNodes.nodes
            .map((node: State) => [nameOf(node.path), node])));
    const namesOf = (user: TestUser, language: string, filters: Record<string, string[]>) => statesOf(user, language, filters).then(states => Object.keys(states).sort());

    // The items are published, then locked, marked or put in work in progress; "never" and "workflow" come after the publication
    before(() => {
        createTestSite(siteKey);
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'states', type: 'jnt:contentFolder',
            children: ITEMS.map(name => ({name, primaryNodeType: 'jnt:text', properties: textOf(name)}))
        });
        publishAndWaitJobEnding(`/sites/${siteKey}`, ['en', 'fr']);
        waitForPublications();
        LATE_ITEMS.forEach(name => addNodeTree(folder, {name, type: 'jnt:text', props: textOf(name)}));
        createTestUser(admin, `/sites/${siteKey}`, ['site-administrator']);
        createTestUser(frenchAdmin, `/sites/${siteKey}`, ['site-administrator'], [{name: 'preferredLanguage', value: 'fr'}]);
        gqlOk(admin, LOCK, {path: item('by-admin')});
        gqlOk(frenchAdmin, LOCK, {path: item('by-fr')});
        gqlOk(asRoot(), 'mutation Mark($path: String!) { jcr { mutateNode(pathOrId: $path) { markForDeletion(comment: "snr") } } }', {path: item('deleted')});
        gqlOk(asRoot(), WIP, {path: item('wip-all'), status: 'ALL_CONTENT', languages: []});
        gqlOk(asRoot(), WIP, {path: item('wip-en'), status: 'LANGUAGES', languages: ['en']});
        gqlOk(asRoot(), WIP, {path: item('wip-fr'), status: 'LANGUAGES', languages: ['fr']});
        gqlOk(asRoot(), WIP, {path: item('wip-en-fr'), status: 'LANGUAGES', languages: ['en', 'fr']});
        gqlOk(asRoot(), 'mutation Start($path: String!) { jcr { mutateNode(pathOrId: $path) { startWorkflow(definition: "jBPM:1-step-publication", language: "en") } } }',
            {path: item('workflow')});
        waitForPublications();
        // The workflow locks the item from a background job. SEARCH asks no field of the lock: on a build without them, each case fails on its own
        cy.waitUntil(() => gqlOk(asRoot(), SEARCH, {siteKey, term: 'quokka', language: 'en'})
            .then(data => matchesOf(data.searchAndReplace.searchNodes.nodes as SearchNode[], item('workflow'))[0]?.notReplaceableReason === 'PUBLICATION_WORKFLOW'),
            {timeout: 30000, interval: 1000, errorMsg: 'the publication workflow locks its item'});
    });

    // A back-office login holds a licence seat until its session expires (60 min): sign out.
    afterEach(() => cy.logout());

    after(() => {
        // jContent, still open, fails on the count of workflow tasks once the workflow is aborted
        cy.window().then(win => win.location.replace('about:blank'));
        abortAllWorkflows();
        ['by-admin', 'by-fr', 'deleted', 'workflow'].forEach(name =>
            gql(asRoot(), 'mutation Clear($path: String!) { jcr { mutateNode(pathOrId: $path) { clearAllLocks } } }', {path: item(name)}));
        deleteUser(admin.username);
        deleteUser(frenchAdmin.username);
        deleteTestSite(siteKey);
    });

    const searchIn = (user: TestUser, language: string, placeholder: string) => {
        cy.login(user.username, user.password);
        cy.visit(`/jahia/jcontent/${siteKey}/${language}/apps/SearchAndReplaceAction`);
        cy.get(`input[placeholder="${placeholder}"]`).should('be.visible').type('quokka{enter}');
        cy.get('table tbody tr').should('have.length', ITEMS.length + LATE_ITEMS.length);
    };

    const ENGLISH = 'Enter text to search for...';
    const FRENCH = 'Entrez le texte à rechercher...';

    // The name of the item ends the path of its row
    const rowName = (row: Element) => row.querySelector('[data-snr-column="path"]')?.textContent?.match(/\/states\/([a-z-]+)$/)?.[1] as string;
    // The badge of each row by the name of its item, read in the cell under its header: [value, label, title, colour] and its icon, or '' for an empty cell
    type Badge = [string, string, string, string] | '';
    const badgesUnder = ($table: JQuery, header: string, role: string) => {
        const index = [...$table.find('thead th')].findIndex(th => th.textContent?.trim() === header);
        expect(index, header).to.be.greaterThan(-1);
        return Object.fromEntries([...$table.find('tbody tr')].map(row => {
            const cell = row.children[index] as HTMLElement;
            const badge = cell.querySelector<HTMLElement>(`[data-snr-role="${role}"]`);
            const value = badge ? [badge.dataset.snrLock || badge.dataset.snrWip, badge.textContent, badge.getAttribute('title'),
                badge.className.match(/moonstone-color_(\w+)/)?.[1], badge.querySelector('svg') ? 'icon' : 'no icon'] : cell.textContent;
            return [rowName(row), value];
        }));
    };
    const expectBadges = (header: string, role: string, expected: Record<string, Badge>) => {
        const all = Object.fromEntries([...ITEMS, ...LATE_ITEMS].map(name => [name, expected[name] ? [...expected[name], 'icon'] : '']));
        cy.get('table').should($table => expect(badgesUnder($table, header, role)).to.deep.eq(all));
    };
    const expectAdjacentHeaders = (headers: string[]) => cy.get('table thead th').should($headers => {
        const names = [...$headers].map(header => header.textContent?.trim());
        expect(names.slice(names.indexOf(headers[0]), names.indexOf(headers[0]) + headers.length)).to.deep.eq(headers);
    });

    // A label that ellipsis cuts is narrower than its text
    const isCut = (badge: HTMLElement) => [...badge.querySelectorAll('span')].some(part => part.scrollWidth > part.clientWidth);
    const expectWholeBadges = (selectors: string[]) => {
        [1600, 1280, 880].forEach(windowWidth => {
            cy.viewport(windowWidth, 900);
            selectors.forEach(selector => cy.get(`table tbody ${selector}`).first().scrollIntoView()
                .should($badge => expect(isCut($badge[0]), `${selector} cut at ${windowWidth} px`).to.eq(false)));
        });
    };

    it('reads the lock and the work in progress of each item for the user and in the language of the search, and filters by them on the server', () => {
        statesOf(admin, 'en').then(states => {
            const read = (name: string) => {
                const {lockStatus, lockKind, lockOwners, workInProgress, workInProgressLanguages} = states[name];
                return {lockStatus, lockKind, lockOwners, workInProgress, workInProgressLanguages};
            };
            const free = {lockStatus: 'NOT_LOCKED', lockKind: null, lockOwners: [], workInProgress: 'OFF', workInProgressLanguages: []};
            expect(read('free')).to.deep.eq(free);
            expect(read('never')).to.deep.eq(free);
            expect(read('by-admin')).to.deep.eq({...free, lockStatus: 'LOCKED_BY_ME', lockKind: 'USER', lockOwners: [admin.username]});
            expect(read('by-fr')).to.deep.eq({...free, lockStatus: 'LOCKED', lockKind: 'USER', lockOwners: [frenchAdmin.username]});
            expect(read('deleted')).to.deep.eq({...free, lockStatus: 'LOCKED', lockKind: 'MARKED_FOR_DELETION'});
            expect(read('workflow')).to.deep.eq({...free, lockStatus: 'LOCKED', lockKind: 'PUBLICATION_WORKFLOW'});
            expect(read('wip-all')).to.deep.eq({...free, workInProgress: 'ALL_CONTENT'});
            expect(read('wip-en')).to.deep.eq({...free, workInProgress: 'LANGUAGE', workInProgressLanguages: ['en']});
            expect(read('wip-fr')).to.deep.eq(free);
            expect(read('wip-en-fr')).to.deep.eq({...free, workInProgress: 'LANGUAGE', workInProgressLanguages: ['en', 'fr']});
        });
        statesOf(admin, 'fr').then(states => {
            expect(states['wip-en'].workInProgress, 'wip-en in French').to.eq('OFF');
            expect(states['wip-fr'], 'wip-fr in French').to.include({workInProgress: 'LANGUAGE'});
            expect(states['wip-fr'].workInProgressLanguages).to.deep.eq(['fr']);
        });
        statesOf(frenchAdmin, 'en').then(states => {
            expect(states['by-fr'].lockStatus, 'by-fr for its owner').to.eq('LOCKED_BY_ME');
            expect(states['by-admin'], 'by-admin for another user').to.include({lockStatus: 'LOCKED', lockKind: 'USER'});
        });
        namesOf(admin, 'en', {lockStatuses: ['NOT_LOCKED']}).should('deep.eq', ['free', 'never', 'wip-all', 'wip-en', 'wip-en-fr', 'wip-fr']);
        namesOf(admin, 'en', {lockStatuses: ['LOCKED_BY_ME']}).should('deep.eq', ['by-admin']);
        namesOf(admin, 'en', {lockStatuses: ['LOCKED']}).should('deep.eq', ['by-fr', 'deleted', 'workflow']);
        namesOf(admin, 'en', {workInProgress: ['OFF']}).should('deep.eq', ['by-admin', 'by-fr', 'deleted', 'free', 'never', 'wip-fr', 'workflow']);
        namesOf(admin, 'en', {workInProgress: ['LANGUAGE']}).should('deep.eq', ['wip-en', 'wip-en-fr']);
        namesOf(admin, 'fr', {workInProgress: ['LANGUAGE']}).should('deep.eq', ['wip-en-fr', 'wip-fr']);
        namesOf(admin, 'en', {workInProgress: ['ALL_CONTENT']}).should('deep.eq', ['wip-all']);
        namesOf(admin, 'en', {lockStatuses: ['NOT_LOCKED'], workInProgress: ['OFF']}).should('deep.eq', ['free', 'never', 'wip-fr']);
        namesOf(admin, 'en', {lockStatuses: ['NOT_LOCKED'], publicationStatuses: ['PUBLISHED']}).should('deep.eq', ['free', 'wip-all', 'wip-en', 'wip-en-fr', 'wip-fr']);
        namesOf(admin, 'en', {lockStatuses: ['LOCKED'], publicationStatuses: ['MARKED_FOR_DELETION']}).should('deep.eq', ['deleted']);
        namesOf(admin, 'en', {lockStatuses: ['LOCKED'], publicationStatuses: ['NEVER_PUBLISHED']}).should('deep.eq', ['workflow']);
    });

    it('shows Lock, Work in progress and Created between Internationalized and Modified, with the chips of jContent and whole at 1600, 1280 and 880 px', () => {
        searchIn(admin, 'en', ENGLISH);
        showColumns('Lock', 'Work in progress', 'Created', 'Modified');
        expectAdjacentHeaders(['Internationalized', 'Lock', 'Work in progress', 'Created', 'Modified']);
        expectBadges('Lock', 'lock-status', {
            'by-admin': ['LOCKED_BY_ME', 'Locked by me', `Locked by ${admin.username}`, 'default'],
            'by-fr': ['LOCKED', 'Locked', `Locked by ${frenchAdmin.username}`, 'default'],
            deleted: ['LOCKED', 'Locked', 'Locked: marked for deletion', 'danger'],
            workflow: ['LOCKED', 'Locked', 'Locked by a publication workflow', 'default']
        });
        expectBadges('Work in progress', 'work-in-progress', {
            'wip-all': ['ALL_CONTENT', 'All content', 'Work in progress: all content (localized and non-localized properties)', 'warning'],
            'wip-en': ['LANGUAGE', 'This language', 'Work in progress: en (excluding non-localized properties)', 'warning'],
            'wip-en-fr': ['LANGUAGE', 'This language', 'Work in progress: en, fr (excluding non-localized properties)', 'warning']
        });
        expectWholeBadges(['[data-snr-lock="LOCKED_BY_ME"]', '[data-snr-wip="LANGUAGE"]', '[data-snr-wip="ALL_CONTENT"]']);
    });

    it('names the columns, the chips and their titles in French, with the whole chips at 1600, 1280 and 880 px', () => {
        searchIn(frenchAdmin, 'en', FRENCH);
        showColumns('Verrouillage', 'Travail en cours', 'Créé', 'Modifié');
        expectAdjacentHeaders(['Internationalisé', 'Verrouillage', 'Travail en cours', 'Créé', 'Modifié']);
        expectBadges('Verrouillage', 'lock-status', {
            'by-admin': ['LOCKED', 'Verrouillé', `Verrouillé par ${admin.username}`, 'default'],
            'by-fr': ['LOCKED_BY_ME', 'Verrouillé par moi', `Verrouillé par ${frenchAdmin.username}`, 'default'],
            deleted: ['LOCKED', 'Verrouillé', 'Verrouillé : marqué pour suppression', 'danger'],
            workflow: ['LOCKED', 'Verrouillé', 'Verrouillé par un workflow de publication', 'default']
        });
        expectBadges('Travail en cours', 'work-in-progress', {
            'wip-all': ['ALL_CONTENT', 'Tout le contenu', 'Travail en cours : tout le contenu (propriétés communes et internationalisées)', 'warning'],
            'wip-en': ['LANGUAGE', 'Cette langue', 'Travail en cours : en (propriétés communes exclues)', 'warning'],
            'wip-en-fr': ['LANGUAGE', 'Cette langue', 'Travail en cours : en, fr (propriétés communes exclues)', 'warning']
        });
        expectWholeBadges(['[data-snr-lock="LOCKED_BY_ME"]', '[data-snr-wip="LANGUAGE"]', '[data-snr-wip="ALL_CONTENT"]']);
    });

    it('reads the work in progress in the language of the search: an item in work in progress in French only shows This language in French alone', () => {
        searchIn(admin, 'fr', ENGLISH);
        showColumns('Work in progress');
        expectBadges('Work in progress', 'work-in-progress', {
            'wip-all': ['ALL_CONTENT', 'All content', 'Work in progress: all content (localized and non-localized properties)', 'warning'],
            'wip-fr': ['LANGUAGE', 'This language', 'Work in progress: fr (excluding non-localized properties)', 'warning'],
            'wip-en-fr': ['LANGUAGE', 'This language', 'Work in progress: en, fr (excluding non-localized properties)', 'warning']
        });
    });

    // A translation holds no jcr:created on Jahia 8.2: the column shows the creation of the item
    it('shows in the Created column the creation of the item, in the time zone of the browser', () => {
        const pad = (value: number) => String(value).padStart(2, '0');
        const local = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
        searchIn(admin, 'en', ENGLISH);
        showColumns('Created');
        cy.contains('table thead th', 'Created').invoke('index').then(column => {
            ['free', 'never'].forEach(name => readProperty(item(name), 'jcr:created').its('value').then((created: string) => {
                cy.contains('table tbody tr', `/states/${name}`).find('td').eq(Number(column)).should('have.text', local(new Date(created)));
            }));
        });
    });

    it('sorts the Lock and the Work in progress columns in the order of their filters, and the Created column by date', () => {
        const expectValues = (role: string, attribute: string, none: string, expected: string[]) => cy.get('table tbody tr').should($rows => expect([...$rows]
            .map(row => row.querySelector<HTMLElement>(`[data-snr-role="${role}"]`)?.getAttribute(attribute) || none)).to.deep.eq(expected));
        const sortBy = (header: string, order: 'ascending' | 'descending') => {
            cy.contains('table thead th', header).click();
            cy.contains('table thead th', header).should('have.attr', 'aria-sort', order);
        };
        const locks = [...Array(6).fill('NOT_LOCKED'), 'LOCKED_BY_ME', 'LOCKED', 'LOCKED', 'LOCKED'];
        const progress = [...Array(7).fill('OFF'), 'LANGUAGE', 'LANGUAGE', 'ALL_CONTENT'];
        searchIn(admin, 'en', ENGLISH);
        showColumns('Lock', 'Work in progress', 'Created');
        sortBy('Lock', 'ascending');
        expectValues('lock-status', 'data-snr-lock', 'NOT_LOCKED', locks);
        sortBy('Lock', 'descending');
        expectValues('lock-status', 'data-snr-lock', 'NOT_LOCKED', [...locks].reverse());
        sortBy('Work in progress', 'ascending');
        expectValues('work-in-progress', 'data-snr-wip', 'OFF', progress);
        sortBy('Work in progress', 'descending');
        expectValues('work-in-progress', 'data-snr-wip', 'OFF', [...progress].reverse());
        statesOf(admin, 'en').then(states => {
            const expectCreated = (expected: number[]) => cy.get('table tbody tr').should($rows => expect([...$rows]
                .map(row => Date.parse(states[rowName(row)].created))).to.deep.eq(expected));
            const sorted = Object.values(states).map(state => Date.parse(state.created)).sort((left, right) => left - right);
            expect(sorted[sorted.length - 1] - sorted[0], 'the late items created a second or more later').to.be.at.least(1000);
            sortBy('Created', 'ascending');
            expectCreated(sorted);
            sortBy('Created', 'descending');
            expectCreated([...sorted].reverse());
        });
    });

    const chip = (filter: string) => cy.get(`[data-snr-role="filter-bar"] [data-filter="${filter}"]`);
    // Each click ticks or unticks a value
    const tick = (filter: string, label: string, close: string, ...values: string[]) => {
        chip(filter).contains('button', label).click();
        cy.get(`[role=dialog][data-filter="${filter}"]`).within(() => {
            values.forEach(value => cy.get(`input[value="${value}"]`).click());
            cy.contains('button', close).click();
        });
    };
    const tickLock = (...values: string[]) => tick('lockStatus', 'Lock', 'Close', ...values);
    const tickWork = (...values: string[]) => tick('workInProgress', 'Work in progress', 'Close', ...values);
    const tickStatus = (...values: string[]) => tick('publicationStatus', 'Publication status', 'Close', ...values);
    const searchAgain = () => cy.get('[data-snr-role="search"]').click();
    const clear = (filter: string, label: string) => cy.get(`[data-snr-role="filter-bar"] [data-filter="${filter}"] button[aria-label="Clear the ${label} filter"]`).click();
    const expectRows = (...names: string[]) => cy.get('table tbody tr')
        .should($rows => expect([...$rows].map(rowName).sort()).to.deep.eq([...names].sort()));
    const expectChoices = (filter: string, values: string[], labels: string[], hint: string) => {
        cy.get(`[role=dialog][data-filter="${filter}"]`).within(() => {
            cy.get('input[type=checkbox]').should($boxes => expect([...$boxes].map(box => (box as HTMLInputElement).value)).to.deep.equal(values));
            labels.forEach(label => cy.contains(new RegExp(`^${label}$`)).should('be.visible'));
            cy.contains(hint).should('be.visible');
        });
    };

    it('shows the Lock and Work in progress filters by default after Publication status, and keeps the items of the ticked values at the next search', () => {
        searchIn(admin, 'en', ENGLISH);
        cy.get('[data-snr-role="filter-bar"] [data-filter]').should($chips => {
            expect([...$chips].map(item => item.dataset.filter)).to.deep.equal(['contentType', 'path', 'publicationStatus', 'lockStatus', 'workInProgress']);
        });
        chip('lockStatus').should('have.class', 'moonstone-empty').and('have.text', 'Lock');
        chip('workInProgress').should('have.class', 'moonstone-empty').and('have.text', 'Work in progress');

        chip('lockStatus').contains('button', 'Lock').click();
        expectChoices('lockStatus', ['NOT_LOCKED', 'LOCKED_BY_ME', 'LOCKED'], ['Not locked', 'Locked by me', 'Locked'],
            'In the language of the search. Locked: you cannot edit the item, and a replacement skips it.');
        cy.get('[role=dialog][data-filter="lockStatus"]').within(() => {
            cy.get('input[value="NOT_LOCKED"]').click();
            cy.contains('button', 'Close').click();
        });
        chip('lockStatus').should('not.have.class', 'moonstone-empty').and('contain.text', 'Lock').and('contain.text', 'Not locked');
        cy.get('[data-snr-role="search-pending"]').should('have.text', 'Click Search to apply the changes');
        searchAgain();
        expectRows('free', 'never', 'wip-all', 'wip-en', 'wip-fr', 'wip-en-fr');
        tickLock('LOCKED_BY_ME');
        chip('lockStatus').should('contain.text', 'Not locked or Locked by me');
        searchAgain();
        expectRows('free', 'never', 'wip-all', 'wip-en', 'wip-fr', 'wip-en-fr', 'by-admin');
        clear('lockStatus', 'Lock');
        tickLock('LOCKED');
        searchAgain();
        expectRows('by-fr', 'deleted', 'workflow');

        chip('workInProgress').contains('button', 'Work in progress').click();
        expectChoices('workInProgress', ['OFF', 'LANGUAGE', 'ALL_CONTENT'], ['Off', 'This language', 'All content'],
            'In the language of the search, as jContent shows it. This language: the texts of this language, not the shared properties.');
        cy.get('[role=dialog][data-filter="workInProgress"]').within(() => {
            cy.get('input[value="OFF"]').click();
            cy.contains('button', 'Close').click();
        });
        chip('workInProgress').should('contain.text', 'Work in progress').and('contain.text', 'Off');
        clear('lockStatus', 'Lock');
        tickLock('NOT_LOCKED');
        searchAgain();
        expectRows('free', 'never', 'wip-fr');
        clear('lockStatus', 'Lock');
        tickWork('OFF', 'LANGUAGE', 'ALL_CONTENT');
        chip('workInProgress').should('contain.text', 'This language or All content');
        searchAgain();
        expectRows('wip-all', 'wip-en', 'wip-en-fr');
    });

    // Work in progress leaves a published item Published
    it('combines the Lock and Work in progress filters with the Publication status filter', () => {
        searchIn(admin, 'en', ENGLISH);
        tickLock('NOT_LOCKED');
        tickStatus('PUBLISHED');
        searchAgain();
        expectRows('free', 'wip-all', 'wip-en', 'wip-en-fr', 'wip-fr');
        tickWork('OFF');
        searchAgain();
        expectRows('free', 'wip-fr');
        tickWork('OFF', 'LANGUAGE');
        searchAgain();
        expectRows('wip-en', 'wip-en-fr');
        tickStatus('PUBLISHED', 'NEVER_PUBLISHED');
        searchAgain();
        cy.contains('No Matches Found').should('be.visible');
        clear('workInProgress', 'Work in progress');
        searchAgain();
        expectRows('never');
        clear('lockStatus', 'Lock');
        tickLock('LOCKED');
        searchAgain();
        expectRows('workflow');
        tickStatus('NEVER_PUBLISHED', 'MARKED_FOR_DELETION');
        searchAgain();
        expectRows('deleted');
    });

    it('names the filters, their values and the chips of the active filters in French', () => {
        searchIn(frenchAdmin, 'en', FRENCH);
        chip('lockStatus').should('have.text', 'Verrouillage');
        chip('workInProgress').should('have.text', 'Travail en cours');
        chip('lockStatus').contains('button', 'Verrouillage').click();
        expectChoices('lockStatus', ['NOT_LOCKED', 'LOCKED_BY_ME', 'LOCKED'], ['Non verrouillé', 'Verrouillé par moi', 'Verrouillé'],
            'Dans la langue de la recherche. Verrouillé : vous ne pouvez pas modifier l\'élément, et un remplacement l\'ignore.');
        cy.get('[role=dialog][data-filter="lockStatus"]').within(() => {
            cy.get('input[value="LOCKED_BY_ME"]').click();
            cy.contains('button', 'Fermer').click();
        });
        chip('lockStatus').should('contain.text', 'Verrouillage').and('contain.text', 'Verrouillé par moi');
        chip('workInProgress').contains('button', 'Travail en cours').click();
        expectChoices('workInProgress', ['OFF', 'LANGUAGE', 'ALL_CONTENT'], ['Désactivé', 'Cette langue', 'Tout le contenu'],
            'Dans la langue de la recherche, tel que jContent l\'affiche. Cette langue : les textes de cette langue, pas les propriétés communes.');
        cy.get('[role=dialog][data-filter="workInProgress"]').within(() => {
            cy.get('input[value="OFF"]').click();
            cy.get('input[value="ALL_CONTENT"]').click();
            cy.contains('button', 'Fermer').click();
        });
        chip('workInProgress').should('contain.text', 'Désactivé ou Tout le contenu');
        cy.get('[data-snr-role="search"]').click();
        expectRows('by-fr');
    });
});
