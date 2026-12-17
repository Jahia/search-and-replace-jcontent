package org.jahia.modules.searchandreplace.graphql.model;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLName;

/**
 * The publication status of an item in a language, as jContent shows it on the left edge of a row in its lists.
 */
@GraphQLName("SearchAndReplacePublicationStatus")
@GraphQLDescription("The publication status of an item in the language of the search, as jContent shows it in its lists")
public enum GqlPublicationStatus {
    @GraphQLDescription("Never published")
    NEVER_PUBLISHED,
    @GraphQLDescription("Published, then unpublished")
    UNPUBLISHED,
    @GraphQLDescription("Marked for deletion, whether it was published or not")
    MARKED_FOR_DELETION,
    @GraphQLDescription("Published, with no change since")
    PUBLISHED,
    @GraphQLDescription("Published, then changed in this language")
    MODIFIED
}
