package org.jahia.modules.searchandreplace.graphql.model;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLField;
import graphql.annotations.annotationTypes.GraphQLName;
import graphql.annotations.annotationTypes.GraphQLNonNull;

/**
 * GraphQL input naming one property of one content item: a row of the search. graphql-java-annotations
 * builds it through its one public constructor, from the parameters named with {@link GraphQLName}.
 */
@GraphQLName("SearchAndReplacePropertyRef")
public class GqlPropertyRefInput {

    private final String nodeUuid;
    private final String name;

    public GqlPropertyRefInput(@GraphQLName("nodeUuid") @GraphQLNonNull String nodeUuid,
                               @GraphQLName("name") @GraphQLNonNull String name) {
        this.nodeUuid = nodeUuid;
        this.name = name;
    }

    @GraphQLField
    @GraphQLNonNull
    @GraphQLDescription("The identifier of the content item that holds the property, as searchNodes returns it")
    public String getNodeUuid() {
        return nodeUuid;
    }

    @GraphQLField
    @GraphQLNonNull
    @GraphQLDescription("The property name, such as jcr:title or text")
    public String getName() {
        return name;
    }
}
