import type {MatchingProperty, PropertyRef, ReplaceableRow, ResultRow, SearchNode} from '../SearchAndReplace.types.ts';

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
        created: node.created,
        lastModified: node.lastModified,
        publicationStatus: node.publicationStatus,
        publicationStatusUser: node.publicationStatusUser,
        publicationStatusDate: node.publicationStatusDate,
        lockStatus: node.lockStatus,
        lockKind: node.lockKind,
        lockOwners: node.lockOwners,
        workInProgress: node.workInProgress,
        workInProgressLanguages: node.workInProgressLanguages,
        property: match.name,
        value: match.value,
        replaceable: match.replaceable && !match.notReplaceableReason,
        notReplaceableReason: match.notReplaceableReason,
        insideWord: Boolean(match.insideWord),
        internationalized: match.sharedByAllLanguages ? 'shared' : 'i18n'
    })));

export const isReplaceableRow = (row: ResultRow): row is ReplaceableRow => row.replaceable;

export const toPropertyRefs = (rows: ResultRow[]): PropertyRef[] => rows.map(row => ({nodeUuid: row.uuid, name: row.property}));

export const groupByItem = (properties: PropertyRef[]): PropertyRef[][] => [...Map.groupBy(properties, property => property.nodeUuid).values()];
