package org.jahia.modules.searchandreplace.graphql.model;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLName;

/**
 * The work in progress of an item in a language, as jContent shows it in its lists.
 */
@GraphQLName("SearchAndReplaceWorkInProgress")
@GraphQLDescription("The work in progress of an item in the language of the search, as jContent shows it in its lists")
public enum GqlWorkInProgress {
    @GraphQLDescription("Not in work in progress in the language of the search")
    OFF,
    @GraphQLDescription("In work in progress in the language of the search, and maybe in other languages: the shared "
            + "properties are not")
    LANGUAGE,
    @GraphQLDescription("In work in progress in every language, the shared properties included")
    ALL_CONTENT
}
