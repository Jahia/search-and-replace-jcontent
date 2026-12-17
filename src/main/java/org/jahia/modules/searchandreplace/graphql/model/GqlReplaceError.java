package org.jahia.modules.searchandreplace.graphql.model;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLField;
import graphql.annotations.annotationTypes.GraphQLName;

/**
 * A selected content item that could not be previewed or replaced: why, and the property at fault when one is.
 */
@GraphQLName("SearchAndReplaceReplaceError")
@GraphQLDescription("A selected content item that could not be previewed or replaced")
public class GqlReplaceError {
    private String nodeUuid;
    private String message;
    private String nodePath;
    private GqlFailureReason reason = GqlFailureReason.OTHER;
    private String property;
    private String propertyLabel;
    private Long maxLength;

    public GqlReplaceError() {
    }

    public GqlReplaceError(String nodeUuid, String message, String nodePath) {
        this.nodeUuid = nodeUuid;
        this.message = message;
        this.nodePath = nodePath;
    }

    @GraphQLField
    public String getNodeUuid() {
        return nodeUuid;
    }

    public void setNodeUuid(String nodeUuid) {
        this.nodeUuid = nodeUuid;
    }

    @GraphQLField
    @GraphQLDescription("The message of the server, in English")
    public String getMessage() {
        return message;
    }

    public void setMessage(String message) {
        this.message = message;
    }

    @GraphQLField
    public String getNodePath() {
        return nodePath;
    }

    public void setNodePath(String nodePath) {
        this.nodePath = nodePath;
    }

    @GraphQLField
    @GraphQLDescription("Why the item failed")
    public GqlFailureReason getReason() {
        return reason;
    }

    public void setReason(GqlFailureReason reason) {
        this.reason = reason;
    }

    @GraphQLField
    @GraphQLDescription("The name of the property at fault, or null when the item as a whole failed")
    public String getProperty() {
        return property;
    }

    public void setProperty(String property) {
        this.property = property;
    }

    @GraphQLField
    @GraphQLDescription("The label of the property at fault in the language of the request, such as Text for text, or null")
    public String getPropertyLabel() {
        return propertyLabel;
    }

    public void setPropertyLabel(String propertyLabel) {
        this.propertyLabel = propertyLabel;
    }

    @GraphQLField
    @GraphQLDescription("For VALUE_TOO_LONG, the most characters the value may hold; null otherwise")
    public Long getMaxLength() {
        return maxLength;
    }

    public void setMaxLength(Long maxLength) {
        this.maxLength = maxLength;
    }
}
