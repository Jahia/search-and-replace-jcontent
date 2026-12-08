package org.jahia.modules.searchandreplace.graphql.model;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLField;
import graphql.annotations.annotationTypes.GraphQLName;
import java.util.List;

/**
 * GraphQL type for a search result node
 */
@GraphQLName("SearchAndReplaceSearchResultNode")
public class GqlSearchResultNode {

    private String uuid;
    private String path;
    private String name;
    private String displayName;
    private String nodeType;
    private String nodeTypeLabel;
    private String created;
    private String lastModified;
    private String parentPath;
    private String parentContainerPath;
    private GqlPublicationStatus publicationStatus;
    private String publicationStatusUser;
    private String publicationStatusDate;
    private GqlLockStatus lockStatus;
    private GqlLockKind lockKind;
    private List<String> lockOwners;
    private GqlWorkInProgress workInProgress;
    private List<String> workInProgressLanguages;
    private List<GqlPropertyMatch> matchingProperties;

    public GqlSearchResultNode() {
    }

    @GraphQLField
    public String getUuid() {
        return uuid;
    }

    public void setUuid(String uuid) {
        this.uuid = uuid;
    }

    @GraphQLField
    public String getPath() {
        return path;
    }

    public void setPath(String path) {
        this.path = path;
    }

    @GraphQLField
    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    @GraphQLField
    public String getDisplayName() {
        return displayName;
    }

    public void setDisplayName(String displayName) {
        this.displayName = displayName;
    }

    @GraphQLField
    public String getNodeType() {
        return nodeType;
    }

    public void setNodeType(String nodeType) {
        this.nodeType = nodeType;
    }

    @GraphQLField
    public String getNodeTypeLabel() {
        return nodeTypeLabel;
    }

    public void setNodeTypeLabel(String nodeTypeLabel) {
        this.nodeTypeLabel = nodeTypeLabel;
    }

    // nosemgrep: jahia-graphql-admin-no-permission - read-only field of a result; searchNodes checks the searchAndReplace permission
    @GraphQLField
    @GraphQLDescription("When the item, or its translation in the language of the search, was created: an ISO 8601 instant in UTC, "
            + "such as 2026-12-05T13:52:18Z")
    public String getCreated() {
        return created;
    }

    public void setCreated(String created) {
        this.created = created;
    }

    @GraphQLField
    @GraphQLDescription("The last modification of the item in the language of the search: the later of the item's own and its "
            + "translation's, as jContent shows it. An ISO 8601 instant in UTC, such as 2026-12-05T13:52:18Z")
    public String getLastModified() {
        return lastModified;
    }

    public void setLastModified(String lastModified) {
        this.lastModified = lastModified;
    }

    @GraphQLField
    public String getParentPath() {
        return parentPath;
    }

    public void setParentPath(String parentPath) {
        this.parentPath = parentPath;
    }

    @GraphQLField
    public String getParentContainerPath() {
        return parentContainerPath;
    }

    public void setParentContainerPath(String parentContainerPath) {
        this.parentContainerPath = parentContainerPath;
    }

    @GraphQLField
    @GraphQLDescription("The publication status of the item in the language of the search, as the publication status filter "
            + "reads it. Null for a status that no value names, such as a page that cannot be published for a missing "
            + "mandatory property.")
    public GqlPublicationStatus getPublicationStatus() {
        return publicationStatus;
    }

    public void setPublicationStatus(GqlPublicationStatus publicationStatus) {
        this.publicationStatus = publicationStatus;
    }

    // nosemgrep: jahia-graphql-admin-no-permission - read-only field of a result; searchNodes checks the searchAndReplace permission
    @GraphQLField
    @GraphQLDescription("The user who set the publication status: the last publisher of a published item, the last "
            + "editor of a modified item, the user who marked an item for deletion, such as root. Null for an item never "
            + "published or unpublished.")
    public String getPublicationStatusUser() {
        return publicationStatusUser;
    }

    public void setPublicationStatusUser(String publicationStatusUser) {
        this.publicationStatusUser = publicationStatusUser;
    }

    // nosemgrep: jahia-graphql-admin-no-permission - read-only field of a result; searchNodes checks the searchAndReplace permission
    @GraphQLField
    @GraphQLDescription("When publicationStatusUser set the publication status: an ISO 8601 instant in UTC, such as "
            + "2026-12-05T13:52:18Z. Null for an item never published or unpublished.")
    public String getPublicationStatusDate() {
        return publicationStatusDate;
    }

    public void setPublicationStatusDate(String publicationStatusDate) {
        this.publicationStatusDate = publicationStatusDate;
    }

    @GraphQLField
    @GraphQLDescription("Whether the item, or its translation in the language of the search, is locked for the user of the "
            + "search, as the lock filter reads it")
    public GqlLockStatus getLockStatus() {
        return lockStatus;
    }

    public void setLockStatus(GqlLockStatus lockStatus) {
        this.lockStatus = lockStatus;
    }

    @GraphQLField
    @GraphQLDescription("What locks the item: a user, a publication workflow or a mark for deletion. Null when the item is "
            + "not locked, or when its lock cannot be read.")
    public GqlLockKind getLockKind() {
        return lockKind;
    }

    public void setLockKind(GqlLockKind lockKind) {
        this.lockKind = lockKind;
    }

    @GraphQLField
    @GraphQLDescription("The users who hold a user lock of the item or of its translation in the language of the search, "
            + "such as root. Empty when no user does.")
    public List<String> getLockOwners() {
        return lockOwners;
    }

    public void setLockOwners(List<String> lockOwners) {
        this.lockOwners = lockOwners;
    }

    @GraphQLField
    @GraphQLDescription("The work in progress of the item in the language of the search, as the work in progress filter "
            + "reads it")
    public GqlWorkInProgress getWorkInProgress() {
        return workInProgress;
    }

    public void setWorkInProgress(GqlWorkInProgress workInProgress) {
        this.workInProgress = workInProgress;
    }

    @GraphQLField
    @GraphQLDescription("The languages of an item in work in progress per language, such as en and fr. Empty for an item "
            + "in work in progress for all its content, or not in work in progress.")
    public List<String> getWorkInProgressLanguages() {
        return workInProgressLanguages;
    }

    public void setWorkInProgressLanguages(List<String> workInProgressLanguages) {
        this.workInProgressLanguages = workInProgressLanguages;
    }

    @GraphQLField
    @GraphQLDescription("The properties of this item whose text, or whose reference target, holds the term, one match "
            + "per property. previewReplace and replaceInNodes take this item's uuid with a property name.")
    public List<GqlPropertyMatch> getMatchingProperties() {
        return matchingProperties;
    }

    public void setMatchingProperties(List<GqlPropertyMatch> matchingProperties) {
        this.matchingProperties = matchingProperties;
    }
}
