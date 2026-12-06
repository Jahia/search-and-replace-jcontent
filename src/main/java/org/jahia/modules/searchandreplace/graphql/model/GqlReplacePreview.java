package org.jahia.modules.searchandreplace.graphql.model;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLField;
import graphql.annotations.annotationTypes.GraphQLName;
import java.util.ArrayList;
import java.util.List;

/**
 * GraphQL type for replace preview
 */
@GraphQLName("SearchAndReplaceReplacePreview")
public class GqlReplacePreview {

    private String nodeUuid;
    private String nodePath;
    private final List<GqlPropertyPreview> propertyPreviews = new ArrayList<>();
    private String error;
    private GqlReplaceError failure;

    public GqlReplacePreview() {
    }

    @GraphQLField
    public String getNodeUuid() {
        return nodeUuid;
    }

    public void setNodeUuid(String nodeUuid) {
        this.nodeUuid = nodeUuid;
    }

    @GraphQLField
    public String getNodePath() {
        return nodePath;
    }

    public void setNodePath(String nodePath) {
        this.nodePath = nodePath;
    }

    @GraphQLField
    public List<GqlPropertyPreview> getPropertyPreviews() {
        return propertyPreviews;
    }

    @GraphQLField
    @GraphQLDescription("Why the item cannot be previewed, or null: the item is missing, unreadable, outside the site or a "
            + "translation node, or a value cannot be read or replaced")
    public String getError() {
        return error;
    }

    public void setError(String error) {
        this.error = error;
    }

    @GraphQLField
    @GraphQLDescription("Why the item cannot be previewed, and the property at fault, or null: the same failure as the error "
            + "of replaceInNodes")
    public GqlReplaceError getFailure() {
        return failure;
    }

    /** Sets the failure and its message as {@link #getError()}. */
    public void setFailure(GqlReplaceError failure) {
        this.failure = failure;
        this.error = failure != null ? failure.getMessage() : null;
    }
}
