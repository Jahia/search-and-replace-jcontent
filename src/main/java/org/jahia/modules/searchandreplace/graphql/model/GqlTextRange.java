package org.jahia.modules.searchandreplace.graphql.model;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLField;
import graphql.annotations.annotationTypes.GraphQLName;

/**
 * GraphQL type for a part of a text value
 */
@GraphQLName("SearchAndReplaceTextRange")
@GraphQLDescription("A part of a text value, from start included to end excluded")
public class GqlTextRange {

    private final int start;
    private final int end;

    public GqlTextRange(int start, int end) {
        this.start = start;
        this.end = end;
    }

    @GraphQLField
    public int getStart() {
        return start;
    }

    @GraphQLField
    public int getEnd() {
        return end;
    }
}
