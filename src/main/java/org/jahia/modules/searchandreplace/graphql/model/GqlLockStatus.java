package org.jahia.modules.searchandreplace.graphql.model;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLName;

/**
 * Whether an item is locked for the user of the search, in the language of the search.
 */
@GraphQLName("SearchAndReplaceLockStatus")
@GraphQLDescription("Whether an item, or its translation in the language of the search, is locked for the user of the search")
public enum GqlLockStatus {
    @GraphQLDescription("No lock")
    NOT_LOCKED,
    @GraphQLDescription("Locked by the user of the search, who can still edit the item: a replacement changes it")
    LOCKED_BY_ME,
    @GraphQLDescription("Locked by another user, a publication workflow or a mark for deletion: the user cannot edit the item, "
            + "and a replacement skips it")
    LOCKED
}
