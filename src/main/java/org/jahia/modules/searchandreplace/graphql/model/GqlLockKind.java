package org.jahia.modules.searchandreplace.graphql.model;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLName;

/**
 * What locks an item, as jContent names it in the header of its content editor.
 */
@GraphQLName("SearchAndReplaceLockKind")
@GraphQLDescription("What locks an item")
public enum GqlLockKind {
    @GraphQLDescription("A user, such as an editor who locked the item in jContent")
    USER,
    @GraphQLDescription("A publication workflow that waits for approval")
    PUBLICATION_WORKFLOW,
    @GraphQLDescription("A mark for deletion")
    MARKED_FOR_DELETION
}
