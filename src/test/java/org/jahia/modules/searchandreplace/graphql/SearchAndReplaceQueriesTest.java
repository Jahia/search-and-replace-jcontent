package org.jahia.modules.searchandreplace.graphql;

import org.jahia.modules.searchandreplace.graphql.model.GqlNotReplaceableReason;
import org.jahia.modules.searchandreplace.graphql.model.GqlReplacePreview;
import org.jahia.modules.searchandreplace.service.TextFields;
import org.jahia.modules.searchandreplace.service.TextReplacer;
import org.junit.Test;

import java.util.Calendar;
import java.util.GregorianCalendar;
import java.util.TimeZone;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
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
                SearchAndReplaceQueries.notReplaceableReason("Acme", "acme", TextReplacer.Mode.CASE_INSENSITIVE, false, null));
        assertNull(SearchAndReplaceQueries.notReplaceableReason("Acme corp", "acme", TextReplacer.Mode.CASE_INSENSITIVE, false, TextFields.Kind.PLAIN));
        assertEquals(GqlNotReplaceableReason.DIFFERENT_SPELLING,
                SearchAndReplaceQueries.notReplaceableReason("Acme corp", "acme", TextReplacer.Mode.EXACT_MATCH, false, TextFields.Kind.PLAIN));
        assertEquals(GqlNotReplaceableReason.DIFFERENT_SPELLING,
                SearchAndReplaceQueries.notReplaceableReason("<p>Ac<em>me</em></p>", "acme", TextReplacer.Mode.CASE_INSENSITIVE, false, TextFields.Kind.HTML));
        assertNull(SearchAndReplaceQueries.notReplaceableReason("<p>Acme &amp; co</p>", "acme & co", TextReplacer.Mode.CASE_INSENSITIVE, false, TextFields.Kind.HTML));
        assertEquals(GqlNotReplaceableReason.DIFFERENT_SPELLING,
                SearchAndReplaceQueries.notReplaceableReason(null, "acme", TextReplacer.Mode.CASE_INSENSITIVE, false, TextFields.Kind.PLAIN));
    }

    @Test
    public void readsTheTextBetweenTheTags() {
        assertEquals(" Acme  corp  ", SearchAndReplaceQueries.withoutTags("<p>Acme <b>corp</b></p>"));
        assertEquals(" corp", SearchAndReplaceQueries.withoutTags("<a<b>corp"));
        assertEquals("1 <> 2 and 3 < 4", SearchAndReplaceQueries.withoutTags("1 <> 2 and 3 < 4"));
        assertEquals("", SearchAndReplaceQueries.withoutTags(""));
    }

    @Test(timeout = 5000)
    public void readsTheTextOfALongValueQuickly() {
        String value = "Acme " + "<b".repeat(200_000);
        assertEquals(value, SearchAndReplaceQueries.withoutTags(value));
    }

    @Test
    public void aMatchWithTheOtherApostropheIsADifferentSpelling() {
        assertEquals(GqlNotReplaceableReason.DIFFERENT_SPELLING, SearchAndReplaceQueries.notReplaceableReason("Durin\u2019s Bane", "Durin's",
                TextReplacer.Mode.CASE_INSENSITIVE, false, TextFields.Kind.PLAIN));
        assertNull(SearchAndReplaceQueries.notReplaceableReason("Durin's Day, Durin\u2019s Bane", "Durin's",
                TextReplacer.Mode.CASE_INSENSITIVE, false, TextFields.Kind.PLAIN));
        assertEquals("Durin's and Durin's", SearchAndReplaceQueries.foldApostrophes("Durin\u2019s and Durin\u02BCs"));
    }

    @Test
    public void tellsAMatchInsideALongerWord() {
        assertTrue(SearchAndReplaceQueries.insideWord("The Dwarves of Erebor", "dwarve", TextReplacer.Mode.CASE_INSENSITIVE,
                TextFields.Kind.PLAIN));
        assertTrue(SearchAndReplaceQueries.insideWord("a dwarve and the Dwarves", "dwarve", TextReplacer.Mode.CASE_INSENSITIVE,
                TextFields.Kind.PLAIN));
        assertFalse(SearchAndReplaceQueries.insideWord("a dwarve alone", "dwarve", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.PLAIN));
        assertFalse(SearchAndReplaceQueries.insideWord("Durin's Day", "Durin", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.PLAIN));
        // Only the occurrences the replacement changes: the text of rich text, in the case of the search
        assertFalse(SearchAndReplaceQueries.insideWord("<p class=\"dwarves\">a dwarve</p>", "dwarve", TextReplacer.Mode.CASE_INSENSITIVE,
                TextFields.Kind.HTML));
        assertFalse(SearchAndReplaceQueries.insideWord("Dwarves and dwarve", "dwarve", TextReplacer.Mode.EXACT_MATCH, TextFields.Kind.PLAIN));
        assertTrue(SearchAndReplaceQueries.insideWord("<p>Caf&eacute;</p>", "caf", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.HTML));
        assertFalse(SearchAndReplaceQueries.insideWord("Dwarves", "dwarve", TextReplacer.Mode.CASE_INSENSITIVE, null));
    }

    @Test
    public void searchesTheIndexForEachApostropheAndWithoutAccents() {
        assertTrue(SearchAndReplaceQueries.buildFullTextSearchExpression("Durin's").startsWith("\"Durin's\" OR \"Durin\u2019s\" OR \"c'Durin's\""));
        assertTrue(SearchAndReplaceQueries.buildFullTextSearchExpression(" Durin\u2019s ").startsWith("\"Durin\u2019s\" OR \"Durin's\" OR \"c'Durin's\""));
        assertTrue(SearchAndReplaceQueries.buildFullTextSearchExpression("Caf\u00e9").startsWith("\"Caf\u00e9\" OR \"Cafe\" OR \"c'Caf\u00e9\""));
        assertEquals("\"42 dwarves\"", SearchAndReplaceQueries.buildFullTextSearchExpression("42 dwarves"));
        assertEquals("\"\\\"hi\\\" \\\\o/\"", SearchAndReplaceQueries.buildFullTextSearchExpression("\"hi\" \\o/"));
    }

    @Test
    public void alsoSearchesTheIndexForTheTermAfterAnElidedWord() {
        String expression = SearchAndReplaceQueries.buildFullTextSearchExpression("agence");
        assertTrue(expression.startsWith("\"agence\" OR \"c'agence\" OR \"d'agence\""));
        assertTrue(expression.contains(" OR \"lorsqu'agence\" OR "));
        assertTrue(expression.contains(" OR \"dell'agence\" OR "));
        assertTrue(expression.endsWith(" OR \"o'agence\""));
        assertEquals(40, expression.split(" OR ").length);
        String accented = SearchAndReplaceQueries.buildFullTextSearchExpression("\u00e9t\u00e9");
        assertTrue(accented.contains(" OR \"d'\u00e9t\u00e9\" OR "));
        assertTrue(accented.contains(" OR \"d'ete\" OR "));
    }

    @Test
    public void aDateIsAnInstantInUtcToTheSecond() {
        Calendar paris = new GregorianCalendar(TimeZone.getTimeZone("Europe/Paris"));
        paris.clear();
        paris.set(2026, Calendar.DECEMBER, 5, 14, 52, 18);
        paris.set(Calendar.MILLISECOND, 985);
        assertEquals("2026-12-05T13:52:18Z", SearchAndReplaceQueries.formatDate(paris));
        assertNull(SearchAndReplaceQueries.formatDate(null));
    }
}
