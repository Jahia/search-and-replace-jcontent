package org.jahia.modules.searchandreplace.graphql.model;

import org.junit.Test;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class GqlReplacementCaseTest {

    @Test
    public void writesTheReplacementAsTypedUnlessTheCallerAsksForTheCaseOfEachHit() {
        assertFalse("no value", GqlReplacementCase.isKeepOriginal(null));
        assertFalse("AS_TYPED", GqlReplacementCase.isKeepOriginal(GqlReplacementCase.AS_TYPED));
        assertTrue("KEEP_ORIGINAL", GqlReplacementCase.isKeepOriginal(GqlReplacementCase.KEEP_ORIGINAL));
    }
}
