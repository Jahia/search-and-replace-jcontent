package org.jahia.modules.searchandreplace.graphql.model;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLName;

/**
 * How the term of a search, a preview or a replacement matches the words of a text.
 */
@GraphQLName("SearchAndReplaceWordMatch")
@GraphQLDescription("How the term matches the words of a text: WHOLE_WORD (the default) or PART_OF_WORD")
public enum GqlWordMatch {
    @GraphQLDescription("The term stands as a word: no letter, digit or underscore touches it, such as \"lux\" in \"lux-type\" and not in \"luxe\"")
    WHOLE_WORD,
    @GraphQLDescription("The term anywhere, inside a longer word too, such as \"lux\" in \"luxe\" and \"deluxe\"")
    PART_OF_WORD;

    /** Whether the value, or its absence, asks for whole words: WHOLE_WORD is the default. */
    public static boolean isWholeWord(GqlWordMatch wordMatch) {
        return wordMatch != PART_OF_WORD;
    }
}
