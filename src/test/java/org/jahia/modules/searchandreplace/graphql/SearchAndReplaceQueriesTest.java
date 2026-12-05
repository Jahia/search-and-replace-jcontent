package org.jahia.modules.searchandreplace.graphql;

import org.jahia.modules.searchandreplace.graphql.model.GqlNotReplaceableReason;
import org.jahia.modules.searchandreplace.graphql.model.GqlReplacePreview;
import org.jahia.modules.searchandreplace.service.TextFields;
import org.jahia.modules.searchandreplace.service.TextReplacer;
import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

public class SearchAndReplaceQueriesTest {

    @Test
    public void aPreviewStartsWithAnEmptyListOfChanges() {
        assertTrue(new GqlReplacePreview().getPropertyPreviews().isEmpty());
    }

    @Test
    public void aMatchIsReplaceableOnlyWhenTheReplacementFindsIt() {
        assertEquals(GqlNotReplaceableReason.NOT_A_TEXT_FIELD,
                SearchAndReplaceQueries.notReplaceableReason("Acme", "acme", TextReplacer.Mode.CASE_INSENSITIVE, null));
        assertNull(SearchAndReplaceQueries.notReplaceableReason("Acme corp", "acme", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.PLAIN));
        assertEquals(GqlNotReplaceableReason.DIFFERENT_SPELLING,
                SearchAndReplaceQueries.notReplaceableReason("Acme corp", "acme", TextReplacer.Mode.EXACT_MATCH, TextFields.Kind.PLAIN));
        assertEquals(GqlNotReplaceableReason.DIFFERENT_SPELLING,
                SearchAndReplaceQueries.notReplaceableReason("<p>Ac<em>me</em></p>", "acme", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.HTML));
        assertNull(SearchAndReplaceQueries.notReplaceableReason("<p>Acme &amp; co</p>", "acme & co", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.HTML));
        assertEquals(GqlNotReplaceableReason.DIFFERENT_SPELLING,
                SearchAndReplaceQueries.notReplaceableReason(null, "acme", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.PLAIN));
    }
}
