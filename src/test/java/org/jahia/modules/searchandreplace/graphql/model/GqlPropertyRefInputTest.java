package org.jahia.modules.searchandreplace.graphql.model;

import graphql.annotations.processor.GraphQLAnnotations;
import graphql.annotations.processor.retrievers.GraphQLTypeRetriever;
import graphql.schema.GraphQLInputObjectType;
import graphql.schema.GraphQLNonNull;
import org.junit.Test;

import static org.junit.Assert.assertTrue;

public class GqlPropertyRefInputTest {

    @Test
    public void theSchemaRequiresTheItemAndTheNameOfEachProperty() {
        GraphQLAnnotations annotations = new GraphQLAnnotations();
        GraphQLTypeRetriever typeRetriever = annotations.getObjectHandler().getTypeRetriever();
        // DXGraphQLProvider names a field after its getter, as getNodeUuid gives nodeUuid
        typeRetriever.getGraphQLFieldRetriever().setAlwaysPrettify(true);
        GraphQLInputObjectType type = (GraphQLInputObjectType) typeRetriever.getGraphQLType(GqlPropertyRefInput.class, annotations.getContainer(), true);
        assertTrue("nodeUuid", type.getField("nodeUuid").getType() instanceof GraphQLNonNull);
        assertTrue("name", type.getField("name").getType() instanceof GraphQLNonNull);
    }
}
