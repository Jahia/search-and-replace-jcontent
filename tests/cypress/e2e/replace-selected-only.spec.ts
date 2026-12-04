import {deleteUser} from '@jahia/cypress';
import {REPLACE, TestUser, addNodeTree, createTestSite, createTestUser, deleteTestSite, gqlOk, props, uuidOf} from '../support/snr';
import {ALL_KINDS_TYPE, installTestDefinitions, uninstallTestDefinitions} from '../support/testDefinitions';
import {edited, expectChanges, publishAll, snapshot} from '../support/snapshot';

/**
 * A replacement changes the pairs of item and property it names, and nothing else. Every value of the
 * site is read before and after, in both workspaces and both languages: another property of the same
 * item, another item, the area content and the sub-page of a page, the other language and the live
 * workspace stay as they were, and only the items changed get a new save stamp. The jContent flow,
 * with its selection over pages, filters and languages, is ui-replace-safety.spec.ts.
 */
describe('Search and replace - the named pairs only', () => {
    const siteKey = 'snr-selection';
    const tree = [`/sites/${siteKey}/home`, `/sites/${siteKey}/contents`];
    const pagePath = `/sites/${siteKey}/home/snr-page`;
    const introPath = `${pagePath}/main/intro`;
    const childPath = `${pagePath}/snr-child`;
    const items = `/sites/${siteKey}/contents/items`;
    const itemPath = (number: string) => `${items}/bilby-${number}`;
    const kindsPath = `${items}/kinds`;
    const admin: TestUser = {username: 'snr-selection-admin', password: 'snrAdmin1234'};

    const translated = (name: string, en: string, fr: string) => [{name, language: 'en', value: en}, {name, language: 'fr', value: fr}];

    before(() => {
        installTestDefinitions();
        createTestSite(siteKey);
        addNodeTree(`/sites/${siteKey}/home`, {
            name: 'snr-page', type: 'jnt:page',
            props: [
                {name: 'j:templateName', value: 'simple'},
                ...translated('jcr:title', 'Bilby page', 'Page bilby'),
                ...translated('jcr:description', 'All about the bilby', 'Tout sur le bilby')
            ],
            children: [
                {name: 'main', primaryNodeType: 'jnt:contentList', children: [
                    {name: 'intro', primaryNodeType: 'jnt:bigText', properties: translated('text', '<p>Bilby intro</p>', '<p>Intro bilby</p>')}
                ]},
                {name: 'snr-child', primaryNodeType: 'jnt:page', properties: [
                    {name: 'j:templateName', value: 'simple'},
                    ...translated('jcr:title', 'Bilby child', 'Enfant bilby')
                ]}
            ]
        });
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'items', type: 'jnt:contentFolder',
            children: [
                ...['01', '02', '03', '04'].map(number => ({
                    name: `bilby-${number}`, primaryNodeType: 'jnt:text', properties: translated('text', `Bilby ${number}`, `Bilby fr ${number}`)
                })),
                {name: 'kinds', primaryNodeType: ALL_KINDS_TYPE, properties: [
                    ...translated('smallText', 'Bilby small', 'Bilby petit'),
                    ...translated('richText', '<p>Bilby <em>rich</em></p>', '<p>Bilby riche</p>'),
                    {name: 'areaText', value: 'Bilby area'},
                    {name: 'multiText', language: 'en', values: ['Bilby one', 'Two bilbies']},
                    {name: 'multiText', language: 'fr', values: ['Bilby un']}
                ]}
            ]
        });
        createTestUser(admin, `/sites/${siteKey}`, ['site-administrator']);
        publishAll(`/sites/${siteKey}`, tree);
    });

    after(() => {
        deleteUser(admin.username);
        deleteTestSite(siteKey);
        uninstallTestDefinitions();
    });

    const replace = (pairs: Array<{path: string; names: string[]}>, term: string, replacement: string, language: string) => {
        const refs: Array<{nodeUuid: string; name: string}> = [];
        pairs.forEach(({path, names}) => uuidOf(path).then(uuid => refs.push(...props(uuid, ...names))));
        return cy.then(() => gqlOk(admin, REPLACE, {siteKey, properties: refs, term, replacement, language}))
            .its('searchAndReplace.replaceInNodes');
    };

    it('changes the named pairs only, in the default workspace and the language of the request', () => {
        snapshot(tree).then(before => {
            replace([
                {path: pagePath, names: ['jcr:description']},
                {path: itemPath('02'), names: ['text']},
                {path: kindsPath, names: ['multiText', 'areaText']}
            ], 'bilby', 'Numbat', 'en').should(result => {
                expect(result.failedNodes).to.deep.eq([]);
                expect(result.totalPropertiesUpdated).to.eq(4);
            });
            snapshot(tree).then(after => expectChanges(before, after, {
                [edited('en', pagePath, 'jcr:description')]: 'All about the Numbat',
                [edited('en', itemPath('02'), 'text')]: 'Numbat 02',
                [edited('en', kindsPath, 'multiText')]: ['Numbat one', 'Two bilbies'],
                // Not translated: the one value shows in each language
                [edited('en', kindsPath, 'areaText')]: 'Numbat area',
                [edited('fr', kindsPath, 'areaText')]: 'Numbat area'
            }, [pagePath, itemPath('02'), kindsPath]));
        });
    });

    it('changes the language of the request only', () => {
        snapshot(tree).then(before => {
            replace([{path: itemPath('03'), names: ['text']}, {path: introPath, names: ['text']}], 'bilby', 'Numbat', 'fr')
                .its('totalPropertiesUpdated').should('eq', 2);
            snapshot(tree).then(after => expectChanges(before, after, {
                [edited('fr', itemPath('03'), 'text')]: 'Numbat fr 03',
                [edited('fr', introPath, 'text')]: '<p>Intro Numbat</p>'
            }, [itemPath('03'), introPath]));
        });
    });

    it('replaces a pair named twice once', () => {
        snapshot(tree).then(before => {
            // A second pass would find the term again in the replacement
            replace([{path: itemPath('04'), names: ['text', 'text']}, {path: itemPath('04'), names: ['text']}], 'bilby', 'Big bilby', 'en')
                .its('totalPropertiesUpdated').should('eq', 1);
            snapshot(tree).then(after => expectChanges(before, after, {
                [edited('en', itemPath('04'), 'text')]: 'Big bilby 04'
            }, [itemPath('04')]));
        });
    });

    it('changes nothing when the named property lacks the term, even though another property of the item holds it', () => {
        snapshot(tree).then(before => {
            replace([{path: childPath, names: ['jcr:description']}, {path: kindsPath, names: ['smallText']}], 'rich', 'Poor', 'en')
                .should(result => {
                    expect(result.successfulNodes).to.deep.eq([]);
                    expect(result.totalPropertiesUpdated).to.eq(0);
                });
            snapshot(tree).then(after => expectChanges(before, after, {}));
        });
    });
});
