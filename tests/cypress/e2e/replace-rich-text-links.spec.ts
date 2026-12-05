import {deleteUser, uploadFile} from '@jahia/cypress';
import {
    PREVIEW,
    PREVIEW_SUMMARY,
    REPLACE,
    SEARCH,
    TestUser,
    addNodeTree,
    asRoot,
    assertEffectiveUser,
    createTestSite,
    createTestUser,
    deleteTestSite,
    gql,
    gqlOk,
    props,
    uuidOf
} from '../support/snr';
import {Snapshot, edited, expectChanges, publishAll, snapshot} from '../support/snapshot';

/**
 * A replacement in a rich text changes the text an editor reads, never its links to pages or its images of the
 * media library. Jahia stores each one as a placeholder in the value and a j:referenceInField child that names the
 * target. The snapshot reads those children too, so a child removed or created again shows as a change.
 */
describe('Search and replace - a rich text keeps its links and images', () => {
    const siteKey = 'snr-links';
    const sitePath = `/sites/${siteKey}`;
    const home = `${sitePath}/home`;
    const contents = `${sitePath}/contents`;
    const files = `${sitePath}/files`;
    const tree = [home, contents];
    const editor: TestUser = {username: 'snr-links-editor', password: 'snrLinks1234'};

    const pageLink = (name: string) => `/cms/{mode}/{lang}${home}/${name}.html`;
    const imageSource = (name: string) => `/files/{workspace}${files}/${name}`;
    const rich = (name: string) => `${contents}/${name}`;
    // The title holds a '>', which does not end the tag
    const linksText = `<p>See <a title="Our offices &gt; Paris > Lyon" href="${pageLink('offices')}">our offices</a>.</p>`
        + `<p><img alt="Our offices" src="${imageSource('offices.png')}" /></p>`;
    const restrictedText = `<p>Our <a href="${pageLink('restricted')}">private page</a> lists every branch.</p>`;
    const missingText = `<p>Our <a href="${pageLink('closed')}">closed shop</a> was a kiosk.</p>`
        + `<p><img alt="kiosk" src="${imageSource('gone.png')}" /></p>`;
    const regexText = `<p>Visit <a href="${pageLink('offices')}">our offices</a> in Grenoble.</p>`;

    const page = (name: string, title: string) => ({
        name, type: 'jnt:page', props: [{name: 'j:templateName', value: 'simple'}, {name: 'jcr:title', language: 'en', value: title}]
    });
    const bigText = (name: string, value: string) => ({name, type: 'jnt:bigText', props: [{name: 'text', language: 'en', value}]});

    before(() => {
        createTestSite(siteKey);
        addNodeTree(home, page('offices', 'Offices'));
        addNodeTree(home, page('closed', 'Closed shop'));
        // A page the editor may not read: its ACL does not inherit the roles granted on the site
        gqlOk(asRoot(), `mutation Restricted($parent: String!) {
            jcr { addNode(parentPathOrId: $parent, name: "restricted", primaryNodeType: "jnt:page", properties: [
                    {name: "j:templateName", value: "simple"}, {name: "jcr:title", language: "en", value: "Restricted"}]) {
                grantRoles(principalType: USER, principalName: "root", roleNames: ["owner"])
                mutateDescendant(relPath: "j:acl") { mutateProperty(name: "j:inherit") { setValue(value: "false", type: BOOLEAN) } }
            } }
        }`, {parent: home});
        uploadFile('snr-image.png', files, 'offices.png', 'image/png');
        uploadFile('snr-image.png', files, 'gone.png', 'image/png');
        // Jahia resolves the links of a value as it saves it: the targets exist first
        addNodeTree(contents, bigText('rich-links', linksText));
        addNodeTree(contents, bigText('rich-restricted', restrictedText));
        addNodeTree(contents, bigText('rich-missing', missingText));
        addNodeTree(contents, bigText('rich-regex', regexText));
        gqlOk(asRoot(), `mutation Gone($page: String!, $image: String!) {
            jcr { page: deleteNode(pathOrId: $page) image: deleteNode(pathOrId: $image) }
        }`, {page: `${home}/closed`, image: `${files}/gone.png`});
        createTestUser(editor, sitePath, ['site-administrator']);
        publishAll(sitePath, tree);
    });

    after(() => {
        deleteUser(editor.username);
        deleteTestSite(siteKey);
    });

    /** The match of the property `text` of the item, as the editor's search lists it. */
    const searchRow = (term: string, path: string) => gqlOk(editor, SEARCH, {siteKey, term, language: 'en'})
        .then(data => {
            const node = data.searchAndReplace.searchNodes.nodes.find((candidate: {path: string}) => candidate.path === path);
            expect(node, `a row for ${path}`).to.exist;
            return node.matchingProperties.find((property: {name: string}) => property.name === 'text');
        });

    const replace = (path: string, term: string, replacement: string, mode = 'CASE_INSENSITIVE') => uuidOf(path)
        .then(uuid => gqlOk(editor, REPLACE, {siteKey, properties: props(uuid, 'text'), term, replacement, language: 'en', mode})
            .its('searchAndReplace.replaceInNodes')
            .then(result => ({uuid, result})));

    const RENDER = `query Render($path: String!) {
        jcr(workspace: LIVE) { nodeByPath(path: $path) {
            renderedContent(view: "default", templateType: "html", contextConfiguration: "module", language: "en") { output }
        } }
    }`;

    it('replaces the text and keeps the link and the image, which still open their targets once published', () => {
        assertEffectiveUser(editor);
        searchRow('offices', rich('rich-links')).its('replaceable').should('eq', true);
        snapshot(tree).then((before: Snapshot) => {
            replace(rich('rich-links'), 'offices', 'agencies').then(({uuid, result}) => {
                expect(result.successfulNodes, 'saved').to.deep.eq([uuid]);
            });
            const key = edited('en', rich('rich-links'), 'text');
            expect(JSON.parse(before[key]), 'a raw ">" in the title').to.contain('Paris > Lyon');
            snapshot(tree).then(after => expectChanges(before, after, {
                [key]: JSON.parse(before[key]).replace('>our offices<', '>our agencies<')
            }, [rich('rich-links')]));
        });
        publishAll(sitePath, tree);
        gqlOk(asRoot(), RENDER, {path: rich('rich-links')}).its('jcr.nodeByPath.renderedContent.output').then((output: string) => {
            const rendered = new DOMParser().parseFromString(output, 'text/html');
            const href = rendered.querySelector('a')!.getAttribute('href')!;
            const src = rendered.querySelector('img')!.getAttribute('src')!;
            expect(rendered.querySelector('a')!.textContent).to.eq('our agencies');
            expect(href, 'the link').to.match(/\/sites\/snr-links\/home\/offices\.html$/);
            expect(src, 'the image').to.match(/\/sites\/snr-links\/files\/offices\.png$/);
            cy.request(href).its('status').should('eq', 200);
            cy.request(src).then(response => {
                expect(response.status).to.eq(200);
                expect(response.headers['content-type']).to.contain('image/png');
            });
        });
    });

    it('replaces in a rich text whose link the editor may not open, and keeps the link', () => {
        // Jahia reads and saves the links of a value with its own rights, so the link resolves for the editor too
        gql(editor, 'query R($path: String!) { jcr { nodeByPath(path: $path) { path } } }', {path: `${home}/restricted`})
            .then(body => expect(body.data?.jcr?.nodeByPath ?? null, 'the editor may not read the page').to.eq(null));
        searchRow('branch', rich('rich-restricted')).its('replaceable').should('eq', true);
        snapshot(tree).then((before: Snapshot) => {
            replace(rich('rich-restricted'), 'branch', 'agency').then(({uuid, result}) => {
                expect(result.successfulNodes, 'saved').to.deep.eq([uuid]);
            });
            const key = edited('en', rich('rich-restricted'), 'text');
            snapshot(tree).then(after => expectChanges(before, after, {
                [key]: JSON.parse(before[key]).replace('every branch', 'every agency')
            }, [rich('rich-restricted')]));
        });
    });

    it('refuses a rich text whose link and image no longer exist, and keeps it as it is', () => {
        searchRow('kiosk', rich('rich-missing')).then(row => {
            expect(row.replaceable, 'replaceable').to.eq(false);
            expect(row.notReplaceableReason).to.eq('MISSING_LINK_TARGET');
        });
        snapshot(tree).then((before: Snapshot) => {
            uuidOf(rich('rich-missing')).then(uuid => {
                gqlOk(editor, PREVIEW, {siteKey, properties: props(uuid, 'text'), term: 'kiosk', replacement: 'stall', language: 'en'})
                    .its('searchAndReplace.previewReplace.0').then(preview => {
                        expect(preview.propertyPreviews).to.deep.eq([]);
                        expect(preview.error).to.match(/links to an item or an image that no longer exists/);
                    });
                gqlOk(editor, PREVIEW_SUMMARY, {siteKey, properties: props(uuid, 'text'), term: 'kiosk', replacement: 'stall', language: 'en'})
                    .its('searchAndReplace.previewReplaceSummary').should('deep.eq', {occurrences: 0, properties: 0, items: 0, failedItems: 1});
            });
            replace(rich('rich-missing'), 'kiosk', 'stall').then(({uuid, result}) => {
                expect(result.failedNodes, 'refused').to.deep.eq([uuid]);
                expect(result.errors[0].message).to.match(/links to an item or an image that no longer exists/);
            });
            snapshot(tree).then(after => expectChanges(before, after, {}));
        });
    });

    it('refuses a replacement that would add a link to a rich text', () => {
        snapshot(tree).then((before: Snapshot) => {
            replace(rich('rich-regex'), 'Grenoble', `<a href="${pageLink('offices')}">Grenoble</a>`, 'REGEX').then(({uuid, result}) => {
                expect(result.failedNodes, 'refused').to.deep.eq([uuid]);
                expect(result.errors[0].message).to.match(/would change a link or an image/);
            });
            snapshot(tree).then(after => expectChanges(before, after, {}));
        });
    });
});
