package org.jahia.modules.searchandreplace.graphql;

import org.jahia.modules.graphql.provider.dxm.BaseGqlClientException;
import org.jahia.modules.searchandreplace.graphql.model.GqlLockStatus;
import org.jahia.modules.searchandreplace.graphql.model.GqlPropertyRefInput;
import org.jahia.modules.searchandreplace.graphql.model.GqlPublicationStatus;
import org.jahia.modules.searchandreplace.graphql.model.GqlSearchFiltersInput;
import org.jahia.modules.searchandreplace.graphql.model.GqlWorkInProgress;
import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;

public class InputValidationTest {

    private static GqlSearchFiltersInput pathFilter(String path) {
        return InputValidation.sanitizeFilters(new GqlSearchFiltersInput(null, null, null, null, null, null, null, path, null, null, null));
    }

    @Test
    public void noPathFilterSearchesTheSite() {
        assertNull(pathFilter("  "));
        assertEquals("/sites/digitall", InputValidation.resolveSearchScope(null, "digitall"));
        GqlSearchFiltersInput typeOnly = InputValidation.sanitizeFilters(new GqlSearchFiltersInput("jnt:text", null, null, null, null, null, null, null, null, null, null));
        assertEquals("/sites/digitall", InputValidation.resolveSearchScope(typeOnly, "digitall"));
    }

    @Test
    public void nodeTypeAndNodeTypesMakeOneList() {
        GqlSearchFiltersInput filters = InputValidation.sanitizeFilters(new GqlSearchFiltersInput(" jnt:page ",
                Arrays.asList("jnt:news", "", "jnt:page"), null, null, null, null, null, null, null, null, null));
        assertEquals(Arrays.asList("jnt:page", "jnt:news"), filters.getNodeTypes());
        assertThrows(BaseGqlClientException.class, () -> InputValidation.sanitizeFilters(new GqlSearchFiltersInput(null,
                Collections.singletonList("jnt:news' or 1=1"), null, null, null, null, null, null, null, null, null)));
    }

    @Test
    public void publicationStatusesAreKeptOnceInTheirOrder() {
        GqlSearchFiltersInput filters = InputValidation.sanitizeFilters(new GqlSearchFiltersInput(null, null, null, null, null, null, null,
                null, Arrays.asList(GqlPublicationStatus.MODIFIED, null, GqlPublicationStatus.NEVER_PUBLISHED, GqlPublicationStatus.MODIFIED),
                null, null));
        assertEquals(Arrays.asList(GqlPublicationStatus.MODIFIED, GqlPublicationStatus.NEVER_PUBLISHED), filters.getPublicationStatuses());
        assertNull(InputValidation.sanitizeFilters(new GqlSearchFiltersInput(null, null, null, null, null, null, null, null,
                Collections.emptyList(), null, null)));
    }

    @Test
    public void lockAndWorkInProgressValuesAreKeptOnceInTheirOrder() {
        GqlSearchFiltersInput filters = InputValidation.sanitizeFilters(new GqlSearchFiltersInput(null, null, null, null, null, null, null,
                null, null, Arrays.asList(GqlLockStatus.LOCKED, null, GqlLockStatus.NOT_LOCKED, GqlLockStatus.LOCKED),
                Arrays.asList(GqlWorkInProgress.OFF, GqlWorkInProgress.OFF)));
        assertEquals(Arrays.asList(GqlLockStatus.LOCKED, GqlLockStatus.NOT_LOCKED), filters.getLockStatuses());
        assertEquals(Collections.singletonList(GqlWorkInProgress.OFF), filters.getWorkInProgress());
        assertNull(InputValidation.sanitizeFilters(new GqlSearchFiltersInput(null, null, null, null, null, null, null, null,
                null, Collections.emptyList(), Collections.singletonList(null))));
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

    @Test
    public void propertiesAreGroupedByItemInTheirOrder() {
        Map<String, Set<String>> grouped = InputValidation.groupProperties(Arrays.asList(
                new GqlPropertyRefInput("b", "text"), new GqlPropertyRefInput("a", "jcr:title"),
                new GqlPropertyRefInput("b", " jcr:title "), new GqlPropertyRefInput("b", "text")));
        Map<String, Set<String>> expected = new LinkedHashMap<>();
        expected.put("b", new LinkedHashSet<>(Arrays.asList("text", "jcr:title")));
        expected.put("a", new LinkedHashSet<>(Collections.singletonList("jcr:title")));
        assertEquals(expected, grouped);
        assertEquals(Arrays.asList("b", "a"), new ArrayList<>(grouped.keySet()));
    }

    @Test
    public void propertyWithoutItemOrValidNameIsRefused() {
        assertThrows(BaseGqlClientException.class, () -> InputValidation.groupProperties(
                Collections.singletonList(new GqlPropertyRefInput(" ", "text"))));
        assertThrows(BaseGqlClientException.class, () -> InputValidation.groupProperties(
                Collections.singletonList(new GqlPropertyRefInput("a", "text/../jcr:uuid"))));
    }

    @Test
    public void aBatchIsCappedByItemsAndByProperties() {
        List<GqlPropertyRefInput> items = new ArrayList<>();
        for (int i = 0; i <= InputValidation.MAX_NODES_PER_REPLACE; i++) {
            items.add(new GqlPropertyRefInput("node-" + i, "text"));
        }
        assertThrows(BaseGqlClientException.class, () -> InputValidation.groupProperties(items));
        assertEquals(InputValidation.MAX_NODES_PER_REPLACE, InputValidation.groupProperties(items.subList(1, items.size())).size());

        List<GqlPropertyRefInput> properties = new ArrayList<>();
        for (int i = 0; i <= InputValidation.MAX_PROPERTIES_PER_REPLACE; i++) {
            properties.add(new GqlPropertyRefInput("node", "p" + i));
        }
        assertThrows(BaseGqlClientException.class, () -> InputValidation.groupProperties(properties));
        assertEquals(InputValidation.MAX_PROPERTIES_PER_REPLACE,
                InputValidation.groupProperties(properties.subList(1, properties.size())).get("node").size());
    }

    @Test
    public void aSearchSkipsAtMostTenThousandRows() {
        assertEquals(0, InputValidation.resolveOffset(null));
        assertEquals(0, InputValidation.resolveOffset(-5));
        assertEquals(400, InputValidation.resolveOffset(400));
        assertEquals(InputValidation.MAX_OFFSET, InputValidation.resolveOffset(10_000));
        assertThrows(BaseGqlClientException.class, () -> InputValidation.resolveOffset(10_001));
    }
}
