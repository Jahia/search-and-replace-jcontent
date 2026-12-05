package org.jahia.modules.searchandreplace.graphql.model;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLField;
import graphql.annotations.annotationTypes.GraphQLName;

/**
 * GraphQL type for what a replacement changes, summed over the properties it names
 */
@GraphQLName("SearchAndReplaceReplaceSummary")
public class GqlReplaceSummary {

    private final int occurrences;
    private final int properties;
    private final int items;
    private final int failedItems;

    public GqlReplaceSummary(int occurrences, int properties, int items, int failedItems) {
        this.occurrences = occurrences;
        this.properties = properties;
        this.items = items;
        this.failedItems = failedItems;
    }

    @GraphQLField
    @GraphQLDescription("The occurrences of the term that the replacement replaces")
    public int getOccurrences() {
        return occurrences;
    }

    @GraphQLField
    @GraphQLDescription("The properties that the replacement changes")
    public int getProperties() {
        return properties;
    }

    @GraphQLField
    @GraphQLDescription("The content items that hold a property the replacement changes")
    public int getItems() {
        return items;
    }

    @GraphQLField
    @GraphQLDescription("The content items whose preview holds an error, such as an item deleted since the search; "
            + "they count in no other field, and previewReplace gives the error of each")
    public int getFailedItems() {
        return failedItems;
    }
}
