import type {MatchingProperty, PropertyRef, ResultRow, SearchNode} from '../SearchAndReplace.types.ts';

/** One row per matching property of each item, in the order of the search. */
export const toResultRows = (nodes: SearchNode[]): ResultRow[] => nodes.flatMap(node => (node.matchingProperties || [])
    .filter((match): match is MatchingProperty => Boolean(match && match.name))
    .map(match => ({
        id: `${node.uuid}/${match.name}`,
        uuid: node.uuid,
        name: node.name,
        displayName: node.displayName,
        nodeType: node.nodeType,
        nodeTypeLabel: node.nodeTypeLabel,
        path: node.path,
        parentContainerPath: node.parentContainerPath,
        lastModified: node.lastModified,
        property: match.name,
        value: match.value,
        replaceable: match.replaceable,
        notReplaceableReason: match.notReplaceableReason
    })));

/** The properties of the rows, as the preview and the replacement take them. */
export const toPropertyRefs = (rows: ResultRow[]): PropertyRef[] => rows.map(row => ({nodeUuid: row.uuid, name: row.property}));

/**
 * The properties grouped by item, in the order of the first property of each item: the order of the
 * previews that previewReplace returns. A page of the preview is a slice of these groups.
 */
export const groupByItem = (properties: PropertyRef[]): PropertyRef[][] => {
    const groups = new Map<string, PropertyRef[]>();
    properties.forEach(property => {
        const group = groups.get(property.nodeUuid);
        if (group) {
            group.push(property);
        } else {
            groups.set(property.nodeUuid, [property]);
        }
    });
    return Array.from(groups.values());
};
