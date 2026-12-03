package org.jahia.modules.searchandreplace.graphql;

import org.jahia.modules.graphql.provider.dxm.BaseGqlClientException;
import org.jahia.modules.searchandreplace.graphql.model.GqlSearchFiltersInput;
import org.junit.Test;

import java.util.Arrays;
import java.util.Collections;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;

public class InputValidationTest {

    private static GqlSearchFiltersInput pathFilter(String path) {
        return InputValidation.sanitizeFilters(new GqlSearchFiltersInput(null, null, null, null, null, null, null, path));
    }

    @Test
    public void noPathFilterSearchesTheSite() {
        assertNull(pathFilter("  "));
        assertEquals("/sites/digitall", InputValidation.resolveSearchScope(null, "digitall"));
        GqlSearchFiltersInput typeOnly = InputValidation.sanitizeFilters(new GqlSearchFiltersInput("jnt:text", null, null, null, null, null, null, null));
        assertEquals("/sites/digitall", InputValidation.resolveSearchScope(typeOnly, "digitall"));
    }

    @Test
    public void nodeTypeAndNodeTypesMakeOneList() {
        GqlSearchFiltersInput filters = InputValidation.sanitizeFilters(new GqlSearchFiltersInput(" jnt:page ",
                Arrays.asList("jnt:news", "", "jnt:page"), null, null, null, null, null, null));
        assertEquals(Arrays.asList("jnt:page", "jnt:news"), filters.getNodeTypes());
        assertThrows(BaseGqlClientException.class, () -> InputValidation.sanitizeFilters(new GqlSearchFiltersInput(null,
                Collections.singletonList("jnt:news' or 1=1"), null, null, null, null, null, null)));
    }

    @Test
    public void pathFilterOfTheSiteIsTheScope() {
        assertEquals("/sites/digitall/home/news", InputValidation.resolveSearchScope(pathFilter(" /sites/digitall/home/news/ "), "digitall"));
        assertEquals("/sites/digitall", InputValidation.resolveSearchScope(pathFilter("/sites/digitall"), "digitall"));
    }

    @Test
    public void pathFilterOutsideTheSiteIsRefused() {
        for (String path : new String[]{"/sites/other/home", "/sites/digitall2/home", "/sites", "/", "sites/digitall/home",
                "/sites/digitall/../other", "/sites/digitall/./home", "/sites/digitall//home"}) {
            GqlSearchFiltersInput filters = pathFilter(path);
            assertThrows(path, BaseGqlClientException.class, () -> InputValidation.resolveSearchScope(filters, "digitall"));
        }
    }
}
