/**
 * A test module that declares one property of each kind, so the specs can check every kind on its own.
 * No content type of Jahia or Digitall has a Double, a Decimal or a Reference outside the system
 * namespaces. The suite builds the jar in the browser (a manifest and a CND, stored without compression)
 * and installs it with the provisioning API, so nothing binary is kept in the repository.
 */

import {StringDictionary} from '@jahia/cypress';
import {asRoot, gqlOk} from './snr';

export const TEST_MODULE = 'search-and-replace-test-definitions';
const TEST_MODULE_VERSION = '1.0.0';

/** The type of the test items: the name of each property says its kind. */
export const ALL_KINDS_TYPE = 'snrtest:allKinds';

/**
 * The properties smallText, richText, areaText and multiText are text fields: a replacement may change
 * them. Every other property holds the term too, but is not a text field. The protected one gets its
 * value at creation, since no session may set a protected property.
 */
const CND = `<jnt = 'http://www.jahia.org/jahia/nt/1.0'>
<jmix = 'http://www.jahia.org/jahia/mix/1.0'>
<snrtest = 'http://www.jahia.org/search-and-replace/test/nt/1.0'>

[snrtest:allKinds] > jnt:content, jmix:droppableContent, jmix:editorialContent
 - smallText (string) i18n
 - richText (string, richtext) i18n
 - areaText (string, textarea)
 - multiText (string) multiple i18n
 - choiceText (string, choicelist) < 'wallaby', 'potoroo', 'numbat'
 - constrainedText (string) < 'code-.*'
 - pickedText (string, picker[type='editorial'])
 - colorText (string, color)
 - hiddenText (string) hidden
 - protectedText (string) = 'protected wallaby' autocreated protected
 - longValue (long)
 - doubleValue (double)
 - decimalValue (decimal)
 - dateValue (date)
 - booleanValue (boolean)
 - weakReference (weakreference)
 - reference (reference)
 - multiLong (long) multiple

[snrtest:residual] > jnt:content, jmix:droppableContent, jmix:editorialContent
 - * (string)
`;

const MANIFEST_HEADERS: Array<[string, string]> = [
    ['Manifest-Version', '1.0'],
    ['Bundle-ManifestVersion', '2'],
    ['Bundle-Name', 'Search And Replace Test Definitions'],
    ['Bundle-SymbolicName', TEST_MODULE],
    ['Bundle-Version', TEST_MODULE_VERSION],
    ['Bundle-Category', 'jahia-module'],
    ['Jahia-Module-Type', 'module'],
    ['Jahia-GroupId', 'org.jahia.pm.modules'],
    ['Jahia-Depends', 'default'],
    ['Jahia-Required-Version', '8.2.0.0'],
    ['Provide-Capability', `com.jahia.modules.dependencies;moduleIdentifier=${TEST_MODULE};moduleVersion:Version="${TEST_MODULE_VERSION}"`],
    ['Require-Capability', 'com.jahia.modules.dependencies;filter:="(moduleIdentifier=default)"']
];

/** A manifest line holds at most 72 bytes; a longer one goes on in lines that start with a space. */
const manifest = (): string => MANIFEST_HEADERS.map(([name, value]) => {
    const line = `${name}: ${value}`;
    const parts = [line.slice(0, 72)];
    for (let index = 72; index < line.length; index += 71) {
        parts.push(` ${line.slice(index, index + 71)}`);
    }

    return parts.join('\r\n');
}).join('\r\n') + '\r\n\r\n';

const CRC_TABLE = Array.from({length: 256}, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    }

    return c >>> 0;
});

const crc32 = (bytes: Uint8Array): number => {
    let c = 0xFFFFFFFF;
    bytes.forEach(byte => {
        c = CRC_TABLE[(c ^ byte) & 0xFF] ^ (c >>> 8);
    });
    return (c ^ 0xFFFFFFFF) >>> 0;
};

const u16 = (n: number): string => String.fromCharCode(n & 0xFF, (n >>> 8) & 0xFF);
const u32 = (n: number): string => u16(n & 0xFFFF) + u16(n >>> 16);

/** A zip archive with no compression, as a binary string (one character per byte). */
const storedZip = (files: Array<{name: string; content: string}>): string => {
    let local = '';
    let central = '';
    files.forEach(file => {
        const bytes = new TextEncoder().encode(file.content);
        // Version 1.0, no flag, stored, 1980-01-01 00:00, CRC, sizes, name length, no extra field
        const header = u16(10) + u16(0) + u16(0) + u16(0) + u16(0x21) + u32(crc32(bytes)) +
            u32(bytes.length) + u32(bytes.length) + u16(file.name.length) + u16(0);
        central += 'PK\x01\x02' + u16(20) + header + u16(0) + u16(0) + u16(0) + u32(0) + u32(local.length) + file.name;
        local += 'PK\x03\x04' + header + file.name + Array.from(bytes, byte => String.fromCharCode(byte)).join('');
    });
    return local + central + 'PK\x05\x06' + u16(0) + u16(0) + u16(files.length) + u16(files.length) +
        u32(central.length) + u32(local.length) + u16(0);
};

/** Installs and starts the test module, and checks that Jahia knows its types. */
export function installTestDefinitions(): void {
    const jar = storedZip([
        {name: 'META-INF/MANIFEST.MF', content: manifest()},
        {name: 'META-INF/definitions.cnd', content: CND}
    ]);
    const fileName = `${TEST_MODULE}-${TEST_MODULE_VERSION}.jar`;
    // The provisioning API reads a Boolean here, which the type of a step does not allow
    const install = {installAndStartBundle: fileName, forceUpdate: true} as unknown as StringDictionary;
    cy.runProvisioningScript({
        script: [install],
        files: [{fileContent: jar, fileName, type: 'application/java-archive'}]
    });
    gqlOk(asRoot(), `{ jcr { nodeTypes(filter: {includeTypes: ["${ALL_KINDS_TYPE}"]}) { nodes { name } } } }`).its('jcr.nodeTypes.nodes').should('deep.eq', [{name: ALL_KINDS_TYPE}]);
}

/** Uninstalls the test module; call it once its items are deleted. */
export function uninstallTestDefinitions(): void {
    cy.runProvisioningScript({
        script: [{uninstallBundle: `org.jahia.pm.modules/${TEST_MODULE}/${TEST_MODULE_VERSION}`}]
    });
}
