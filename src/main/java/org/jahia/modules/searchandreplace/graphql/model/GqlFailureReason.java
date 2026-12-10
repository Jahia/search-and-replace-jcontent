package org.jahia.modules.searchandreplace.graphql.model;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLName;

/**
 * Why a selected content item could not be previewed or replaced, so the UI writes the message in its own language.
 */
@GraphQLName("SearchAndReplaceFailureReason")
@GraphQLDescription("Why a selected content item could not be previewed or replaced")
public enum GqlFailureReason {
    @GraphQLDescription("The item waits for the approval of a publication workflow")
    PUBLICATION_WORKFLOW,
    @GraphQLDescription("The item is marked for deletion")
    MARKED_FOR_DELETION,
    @GraphQLDescription("Another user locked the item")
    LOCKED,
    @GraphQLDescription("The user locked the item")
    LOCKED_BY_ME,
    @GraphQLDescription("The replacement would make the value of `property` longer than `maxLength` characters")
    VALUE_TOO_LONG,
    @GraphQLDescription("A link or an image of the rich text `property` points to an item that no longer exists, and a "
            + "replacement would remove it")
    MISSING_LINK_TARGET,
    @GraphQLDescription("The replacement would change a link or an image of the rich text `property`")
    LINK_CHANGED,
    @GraphQLDescription("The regular expression ran out of time")
    REGEX_TIMEOUT,
    @GraphQLDescription("The item is missing, unreadable, outside the site or a translation node")
    NOT_FOUND,
    @GraphQLDescription("The user may not change the item")
    ACCESS_DENIED,
    @GraphQLDescription("Another failure: `message` says which")
    OTHER
}
