package org.jahia.modules.searchandreplace.graphql.model;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLField;
import graphql.annotations.annotationTypes.GraphQLName;

import java.util.List;

/**
 * GraphQL input for search filters. graphql-java-annotations builds it through its one public
 * constructor, from the parameters named with {@link GraphQLName}: a no-argument constructor would
 * receive no filter.
 */
@GraphQLName("SearchAndReplaceSearchFiltersInput")
public class GqlSearchFiltersInput {

    private final String nodeType;
    private final List<String> nodeTypes;
    private final String createdBefore;
    private final String createdAfter;
    private final String modifiedBefore;
    private final String modifiedAfter;
    private final List<String> properties;
    private final String path;
    private final List<GqlPublicationStatus> publicationStatuses;
    private final List<GqlLockStatus> lockStatuses;
    private final List<GqlWorkInProgress> workInProgress;

    public GqlSearchFiltersInput(@GraphQLName("nodeType") String nodeType,
                                 @GraphQLName("nodeTypes") List<String> nodeTypes,
                                 @GraphQLName("createdBefore") String createdBefore,
                                 @GraphQLName("createdAfter") String createdAfter,
                                 @GraphQLName("modifiedBefore") String modifiedBefore,
                                 @GraphQLName("modifiedAfter") String modifiedAfter,
                                 @GraphQLName("properties") List<String> properties,
                                 @GraphQLName("path") String path,
                                 @GraphQLName("publicationStatuses") List<GqlPublicationStatus> publicationStatuses,
                                 @GraphQLName("lockStatuses") List<GqlLockStatus> lockStatuses,
                                 @GraphQLName("workInProgress") List<GqlWorkInProgress> workInProgress) {
        this.nodeType = nodeType;
        this.nodeTypes = nodeTypes;
        this.createdBefore = createdBefore;
        this.createdAfter = createdAfter;
        this.modifiedBefore = modifiedBefore;
        this.modifiedAfter = modifiedAfter;
        this.properties = properties;
        this.path = path;
        this.publicationStatuses = publicationStatuses;
        this.lockStatuses = lockStatuses;
        this.workInProgress = workInProgress;
    }

    @GraphQLField
    @GraphQLDescription("Keeps the results of this type. With nodeTypes, a result of any of the types is kept.")
    public String getNodeType() {
        return nodeType;
    }

    @GraphQLField
    @GraphQLDescription("Keeps the results of any of these types, such as jnt:news or jnt:page.")
    public List<String> getNodeTypes() {
        return nodeTypes;
    }

    // nosemgrep: jahia-graphql-admin-no-permission - read-only input field of the search filters; searchNodes checks the searchAndReplace permission
    @GraphQLField
    public String getCreatedBefore() {
        return createdBefore;
    }

    // nosemgrep: jahia-graphql-admin-no-permission - read-only input field of the search filters; searchNodes checks the searchAndReplace permission
    @GraphQLField
    public String getCreatedAfter() {
        return createdAfter;
    }

    @GraphQLField
    public String getModifiedBefore() {
        return modifiedBefore;
    }

    @GraphQLField
    public String getModifiedAfter() {
        return modifiedAfter;
    }

    @GraphQLField
    public List<String> getProperties() {
        return properties;
    }

    @GraphQLField
    @GraphQLDescription("Keeps the results at this path or below it, such as /sites/digitall/home/news. The path must be in the site.")
    public String getPath() {
        return path;
    }

    @GraphQLField
    @GraphQLDescription("Keeps the results with any of these publication statuses in the language of the search, such as MODIFIED. "
            + "An item marked for deletion has the status MARKED_FOR_DELETION, whatever its publication.")
    public List<GqlPublicationStatus> getPublicationStatuses() {
        return publicationStatuses;
    }

    @GraphQLField
    @GraphQLDescription("Keeps the results with any of these lock statuses for the user of the search, in the language of the "
            + "search, such as NOT_LOCKED.")
    public List<GqlLockStatus> getLockStatuses() {
        return lockStatuses;
    }

    @GraphQLField
    @GraphQLDescription("Keeps the results with any of these work in progress values in the language of the search, such as OFF.")
    public List<GqlWorkInProgress> getWorkInProgress() {
        return workInProgress;
    }
}
