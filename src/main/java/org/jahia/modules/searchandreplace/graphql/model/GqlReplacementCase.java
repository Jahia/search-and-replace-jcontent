package org.jahia.modules.searchandreplace.graphql.model;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLName;

/**
 * The case in which a preview or a replacement writes the replacement.
 */
@GraphQLName("SearchAndReplaceReplacementCase")
@GraphQLDescription("The case in which the replacement is written: AS_TYPED (the default) or KEEP_ORIGINAL")
public enum GqlReplacementCase {
    @GraphQLDescription("The replacement as typed, on every occurrence")
    AS_TYPED,
    @GraphQLDescription("The replacement in the case of each occurrence, with the searchMode CASE_INSENSITIVE: in capitals for \"DWARF\", "
            + "in lower case for \"dwarf\", with a capital first letter for \"Dwarf\", as typed for any other occurrence. A replacement "
            + "that differs from the term only by its case is written as typed, and so is every replacement with EXACT_MATCH or REGEX")
    KEEP_ORIGINAL;

    /** Whether the value, or its absence, asks for the case of each occurrence: AS_TYPED is the default. */
    public static boolean isKeepOriginal(GqlReplacementCase replacementCase) {
        return replacementCase == KEEP_ORIGINAL;
    }
}
