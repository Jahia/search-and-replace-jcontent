import {deleteUser} from '@jahia/cypress';
import {
    PREVIEW,
    REPLACE,
    SEARCH,
    SearchNode,
    TestUser,
    addNodeTree,
    createTestSite,
    createTestUser,
    deleteTestSite,
    gqlOk,
    matchesOf,
    props,
    uuidOf
} from '../support/snr';
import {ALL_KINDS_TYPE, installTestDefinitions, uninstallTestDefinitions} from '../support/testDefinitions';
import {edited, expectChanges, publishAll, snapshot} from '../support/snapshot';

describe('Search and replace - text fields only', () => {
    const siteKey = 'snr-kinds';
    const folder = `/sites/${siteKey}/contents/kinds`;
    const kindsPath = `${folder}/all-kinds`;
    const residualPath = `${folder}/residual`;
    // An external link lives in a link list
    const linkPath = `${folder}/links/link`;
    const referencePath = `${folder}/content-reference`;
    const namedPath = `${folder}/wallaby-named`;
    const admin: TestUser = {username: 'snr-kinds-admin', password: 'snrAdmin1234'};

    const kindsValues = {
        smallText: {en: 'Wallaby small', fr: 'Wallaby petit'},
        richText: {en: '<p>Wallaby <a href="/wallaby" title="wallaby">rich</a></p>', fr: '<p>Wallaby riche</p>'},
        areaText: 'Wallaby area',
        multiText: {en: ['Wallaby one', 'Two wallaby'], fr: ['Wallaby un']}
    };

    before(() => {
        installTestDefinitions();
        createTestSite(siteKey);
        addNodeTree(`/sites/${siteKey}/contents`, {
            name: 'kinds', type: 'jnt:contentFolder',
            children: [
                {name: 'wallaby-named', primaryNodeType: 'jnt:text', properties: [{name: 'text', language: 'en', value: 'Named after the term'}]},
                {name: 'residual', primaryNodeType: 'snrtest:residual', properties: [{name: 'freeText', value: 'Wallaby residual'}]},
                {name: 'links', primaryNodeType: 'jnt:linkList', children: [
                    {name: 'link', primaryNodeType: 'jnt:externalLink', properties: [
                        {name: 'j:url', value: 'https://wallaby.example/wallaby'},
                        {name: 'jcr:title', language: 'en', value: 'Wallaby link'}
                    ]}
                ]}
            ]
        });
        uuidOf(namedPath).then(namedUuid => {
            addNodeTree(folder, {
                name: 'all-kinds', type: ALL_KINDS_TYPE,
                props: [
                    {name: 'smallText', language: 'en', value: kindsValues.smallText.en},
                    {name: 'smallText', language: 'fr', value: kindsValues.smallText.fr},
                    {name: 'richText', language: 'en', value: kindsValues.richText.en},
                    {name: 'richText', language: 'fr', value: kindsValues.richText.fr},
                    {name: 'areaText', value: kindsValues.areaText},
                    {name: 'multiText', language: 'en', values: kindsValues.multiText.en},
                    {name: 'multiText', language: 'fr', values: kindsValues.multiText.fr},
                    {name: 'choiceText', value: 'wallaby'},
                    {name: 'constrainedText', value: 'code-wallaby'},
                    {name: 'pickedText', value: 'wallaby'},
                    {name: 'colorText', value: 'wallaby'},
                    {name: 'hiddenText', value: 'hidden wallaby'},
                    {name: 'longValue', value: '4242', type: 'LONG'},
                    {name: 'doubleValue', value: '42.5', type: 'DOUBLE'},
                    {name: 'decimalValue', value: '42.25', type: 'DECIMAL'},
                    {name: 'dateValue', value: '2042-04-02T10:00:00.000Z', type: 'DATE'},
                    {name: 'booleanValue', value: 'true', type: 'BOOLEAN'},
                    {name: 'weakReference', value: namedUuid, type: 'WEAKREFERENCE'},
                    {name: 'reference', value: namedUuid, type: 'REFERENCE'},
                    {name: 'multiLong', values: ['42', '4242'], type: 'LONG'},
                    {name: 'snrtest:unlabelled', value: 'Wallaby unlabelled'}
                ]
            });
            addNodeTree(folder, {
                name: 'content-reference', type: 'jnt:contentReference',
                props: [{name: 'j:node', value: namedUuid, type: 'WEAKREFERENCE'}]
            });
        });
        createTestUser(admin, `/sites/${siteKey}`, ['site-administrator']);
        publishAll(`/sites/${siteKey}`, [folder]);
    });

    after(() => {
        deleteUser(admin.username);
        deleteTestSite(siteKey);
        uninstallTestDefinitions();
    });

    it('lists the text fields as replaceable, any other string as not, and no hidden property', () => {
        gqlOk(admin, SEARCH, {siteKey, term: 'wallaby', language: 'en'}).its('searchAndReplace.searchNodes.nodes').should((nodes: SearchNode[]) => {
            const reasonsOf = (path: string) => Object.fromEntries(matchesOf(nodes, path).map(match => [match.name, match.notReplaceableReason]));
            expect(reasonsOf(kindsPath), 'the strings and the references of the item; a number, a date or a Boolean holds no term').to.deep.eq({
                smallText: null,
                richText: null,
                areaText: null,
                multiText: null,
                'snrtest:unlabelled': null,
                choiceText: 'NOT_A_TEXT_FIELD',
                constrainedText: 'NOT_A_TEXT_FIELD',
                pickedText: 'NOT_A_TEXT_FIELD',
                colorText: 'NOT_A_TEXT_FIELD',
                protectedText: 'NOT_A_TEXT_FIELD',
                weakReference: 'REFERENCE',
                reference: 'REFERENCE'
            });
            expect(reasonsOf(namedPath)).to.deep.eq({'j:nodename': 'SYSTEM_NAME'});
            expect(reasonsOf(referencePath)).to.deep.eq({'j:node': 'REFERENCE'});
            expect(reasonsOf(residualPath)).to.deep.eq({freeText: 'NOT_A_TEXT_FIELD'});
            expect(reasonsOf(linkPath)).to.deep.eq({'jcr:title': null, 'j:url': 'NOT_A_TEXT_FIELD'});
        });
    });

    const notTextFields: Array<{title: string; path: string; name: string; term: string; held?: boolean}> = [
        {title: 'a list value', path: kindsPath, name: 'choiceText', term: 'wallaby'},
        {title: 'a string with a value constraint', path: kindsPath, name: 'constrainedText', term: 'wallaby'},
        {title: 'a string edited with a picker', path: kindsPath, name: 'pickedText', term: 'wallaby'},
        {title: 'a string edited with a colour selector', path: kindsPath, name: 'colorText', term: 'wallaby'},
        {title: 'a hidden string', path: kindsPath, name: 'hiddenText', term: 'wallaby'},
        {title: 'a protected string', path: kindsPath, name: 'protectedText', term: 'wallaby'},
        {title: 'a string of a residual definition', path: residualPath, name: 'freeText', term: 'wallaby'},
        {title: 'a URL', path: linkPath, name: 'j:url', term: 'wallaby'},
        {title: 'a Long', path: kindsPath, name: 'longValue', term: '42'},
        {title: 'a multiple Long', path: kindsPath, name: 'multiLong', term: '42'},
        {title: 'a Double', path: kindsPath, name: 'doubleValue', term: '42'},
        {title: 'a Decimal', path: kindsPath, name: 'decimalValue', term: '42'},
        {title: 'a Date', path: kindsPath, name: 'dateValue', term: '2042'},
        {title: 'a Boolean', path: kindsPath, name: 'booleanValue', term: 'true'},
        {title: 'the system name', path: namedPath, name: 'j:nodename', term: 'wallaby'},
        {title: 'the primary type', path: kindsPath, name: 'jcr:primaryType', term: 'snrtest'},
        {title: 'the creator', path: kindsPath, name: 'jcr:createdBy', term: 'root'},
        {title: 'the creation date', path: kindsPath, name: 'jcr:created', term: '20'},
        {title: 'a property the item does not hold', path: kindsPath, name: 'missingText', term: 'wallaby', held: false}
    ];

    notTextFields.forEach(({title, path, name, term, held = true}) => {
        it(`changes nothing in ${title} (${name}), named on its own`, () => {
            snapshot([folder]).then(before => {
                const stored = before[edited('en', path, name)];
                if (held) {
                    expect(stored?.toLowerCase(), `the stored ${name}`).to.contain(term.toLowerCase());
                } else {
                    expect(stored, `no stored ${name}`).to.be.undefined;
                }

                uuidOf(path).then(uuid => {
                    const variables = {siteKey, properties: props(uuid, name), term, replacement: '13', language: 'en'};
                    gqlOk(admin, PREVIEW, variables).its('searchAndReplace.previewReplace.0.propertyPreviews').should('deep.eq', []);
                    gqlOk(admin, REPLACE, variables).its('searchAndReplace.replaceInNodes').should(result => {
                        expect(result.failedNodes, 'no failure').to.deep.eq([]);
                        expect(result.unchangedNodes).to.deep.eq([uuid]);
                        expect(result.totalPropertiesUpdated).to.eq(0);
                    });
                });
                snapshot([folder]).then(after => expectChanges(before, after, {}));
            });
        });
    });

    it('changes nothing in a reference or a weak reference, named with the term of their row or a part of the identifier they hold', () => {
        snapshot([folder]).then(before => {
            uuidOf(namedPath).then(namedUuid => {
                ['wallaby', namedUuid.slice(0, 8)].forEach(term => {
                    uuidOf(kindsPath).then(uuid => {
                        gqlOk(admin, REPLACE, {siteKey, properties: props(uuid, 'reference', 'weakReference', 'jcr:uuid'), term, replacement: '00000000', language: 'en'})
                            .its('searchAndReplace.replaceInNodes')
                            .should(result => expect(result.unchangedNodes, term).to.deep.eq([uuid]));
                    });
                    uuidOf(referencePath).then(uuid => {
                        gqlOk(admin, REPLACE, {siteKey, properties: props(uuid, 'j:node'), term, replacement: '00000000', language: 'en'})
                            .its('searchAndReplace.replaceInNodes')
                            .should(result => expect(result.unchangedNodes, term).to.deep.eq([uuid]));
                    });
                });
            });
            snapshot([folder]).then(after => expectChanges(before, after, {}));
        });
    });

    it('names a previewed property by its label, or by its technical name alone when its definition has no label', () => {
        const term = 'wallaby';
        uuidOf(kindsPath).then(uuid => {
            gqlOk(admin, PREVIEW, {siteKey, properties: props(uuid, 'smallText', 'snrtest:unlabelled'), term, replacement: 'Numbat', language: 'en'})
                .its('searchAndReplace.previewReplace.0.propertyPreviews')
                .should((previews: Array<{name: string; label: string}>) => {
                    expect(previews.map(preview => [preview.name, preview.label])).to.have.deep.members([
                        ['smallText', 'smallText'],
                        ['snrtest:unlabelled', 'snrtest:unlabelled']
                    ]);
                });
        });
        uuidOf(linkPath).then(uuid => {
            gqlOk(admin, PREVIEW, {siteKey, properties: props(uuid, 'jcr:title'), term, replacement: 'Numbat', language: 'en'})
                .its('searchAndReplace.previewReplace.0.propertyPreviews.0.label').should('eq', 'Title');
        });
    });

    it('previews the parts that the replacement writes in each value of a multiple field, and in a rich text', () => {
        uuidOf(kindsPath).then(uuid => {
            gqlOk(admin, PREVIEW, {siteKey, properties: props(uuid, 'multiText', 'richText'), term: 'wallaby', replacement: 'Numbat', language: 'en'})
                .its('searchAndReplace.previewReplace.0.propertyPreviews').should(previews => {
                    const shown = Object.fromEntries(previews.map((preview: {name: string}) => [preview.name, preview]));
                    // The values of a multiple field are joined with a line break: "Numbat one\nTwo Numbat"
                    expect(shown.multiText.newValue).to.eq('Numbat one\nTwo Numbat');
                    expect(shown.multiText.written).to.deep.eq([{start: 0, end: 6}, {start: 15, end: 21}]);
                    // The link keeps "wallaby" in its attributes: only the text is written
                    expect(shown.richText.newValue).to.eq('<p>Numbat <a href="/wallaby" title="wallaby">rich</a></p>');
                    expect(shown.richText.written).to.deep.eq([{start: 3, end: 9}]);
                });
        });
    });

    it('changes the text fields of the same item: small text, text area, rich text and each value of a multiple one', () => {
        snapshot([folder]).then(before => {
            uuidOf(kindsPath).then(uuid => {
                gqlOk(admin, REPLACE, {
                    siteKey, properties: props(uuid, 'smallText', 'areaText', 'richText', 'multiText', 'choiceText', 'longValue'),
                    term: 'wallaby', replacement: 'Numbat', language: 'en'
                }).its('searchAndReplace.replaceInNodes').should(result => {
                    expect(result.successfulNodes).to.deep.eq([uuid]);
                    expect(result.totalPropertiesUpdated).to.eq(4);
                });
            });
            snapshot([folder]).then(after => expectChanges(before, after, {
                [edited('en', kindsPath, 'smallText')]: 'Numbat small',
                [edited('en', kindsPath, 'richText')]: '<p>Numbat <a href="/wallaby" title="wallaby">rich</a></p>',
                [edited('en', kindsPath, 'multiText')]: ['Numbat one', 'Two Numbat'],
                // Not translated: the one value shows in each language
                [edited('en', kindsPath, 'areaText')]: 'Numbat area',
                [edited('fr', kindsPath, 'areaText')]: 'Numbat area'
            }, [kindsPath]));
        });
    });
});
