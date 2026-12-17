package org.jahia.modules.searchandreplace.graphql.model;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLName;

/**
 * Why a property that contains the searched term is not changed by a replacement.
 */
@GraphQLName("SearchAndReplaceNotReplaceableReason")
@GraphQLDescription("Why a matching property is not changed by a replacement")
public enum GqlNotReplaceableReason {
    /** A system, protected or choicelist property, a URL: never replaced. */
    @GraphQLDescription("Not a text field an editor writes (system property, URL, choicelist)")
    NOT_A_TEXT_FIELD,
    /** A text field where the term appears only inside markup, with other accents or apostrophes, or split by formatting. */
    @GraphQLDescription("The term appears only inside markup, with other accents or apostrophes, or split by formatting, which the "
            + "replacement does not change")
    DIFFERENT_SPELLING,
    /** The system name of the item, the last segment of its path. */
    @GraphQLDescription("The term is in the system name of the item, which the replacement does not change")
    SYSTEM_NAME,
    /** A reference or weak reference to an item whose system name or title holds the term. */
    @GraphQLDescription("A reference to an item whose system name or title holds the term; the value gives that item's title and path")
    REFERENCE,
    /** A rich text with a link or an image whose target no longer exists: a replacement would remove the link. */
    @GraphQLDescription("A rich text with a link or an image whose target no longer exists, which a replacement would remove")
    MISSING_LINK_TARGET,
    /** The item waits for the approval of a publication workflow, which locks it. */
    @GraphQLDescription("The item waits for the approval of a publication workflow, which locks it")
    PUBLICATION_WORKFLOW,
    /** The item is marked for deletion, which locks it. */
    @GraphQLDescription("The item is marked for deletion, which locks it")
    MARKED_FOR_DELETION,
    /** Another user locked the item. */
    @GraphQLDescription("Another user locked the item")
    LOCKED,
    /** The user locked the item. */
    @GraphQLDescription("The user locked the item")
    LOCKED_BY_ME
}
