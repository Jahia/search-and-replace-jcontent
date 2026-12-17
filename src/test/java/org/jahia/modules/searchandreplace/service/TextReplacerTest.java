package org.jahia.modules.searchandreplace.service;

import org.junit.Test;

import java.util.List;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.fail;

public class TextReplacerTest {

    private static String html(String value, String term, String replacement) {
        return TextReplacer.replace(value, term, replacement, TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.HTML);
    }

    private static String plain(String value, String term, String replacement, TextReplacer.Mode mode) {
        return TextReplacer.replace(value, term, replacement, mode, TextFields.Kind.PLAIN);
    }

    // The new value, with each part that the replacement writes in brackets
    private static String written(TextReplacer.Result result) {
        StringBuilder marked = new StringBuilder(result.getValue());
        List<TextReplacer.Range> written = result.getWritten();
        for (int i = written.size() - 1; i >= 0; i--) {
            marked.insert(written.get(i).getEnd(), ']').insert(written.get(i).getStart(), '[');
        }
        return marked.toString();
    }

    @Test
    public void givesThePartsThatTheReplacementWritesAndNoTextThatWasThere() {
        assertEquals("[Elves] fight, Elves watch, elves sing, [Elves] flee", written(TextReplacer.apply(
                "Orcs fight, Elves watch, elves sing, orcs flee", "orcs", "Elves", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.PLAIN)));
        // In rich text, the escaped replacement is written whole, and the markup is never written
        assertEquals("<p>[Tom &amp; Jerry] and <em title=\"orcs\">[Tom &amp; Jerry]</em></p>", written(TextReplacer.apply(
                "<p>Orcs and <em title=\"orcs\">orcs</em></p>", "orcs", "Tom & Jerry", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.HTML)));
        // An occurrence that the replacement leaves as it is gets no part
        assertEquals("Acme and [Acme]", written(TextReplacer.apply("Acme and acme", "acme", "Acme", TextReplacer.Mode.CASE_INSENSITIVE,
                TextFields.Kind.PLAIN)));
        assertEquals("[Wood Elves] and [WOOD ELVES]", written(TextReplacer.apply("Dwarves and DWARVES", "dwarves", "wood Elves",
                TextReplacer.Mode.CASE_INSENSITIVE, false, true, TextFields.Kind.PLAIN, new TextReplacer.RegexBudget())));
        // A group reference is written as the regular expression expands it
        assertEquals("[b-a] and [d-c]", written(TextReplacer.apply("a-b and c-d", "(\\w)-(\\w)", "$2-$1", TextReplacer.Mode.REGEX,
                TextFields.Kind.PLAIN)));
        assertEquals(new TextReplacer.Range(15, 21), new TextReplacer.Range(4, 10).shifted(11));
    }

    @Test
    public void richTextKeepsAttributesAndReplacesText() {
        assertEquals("<p>Globex sells <a href=\"https://acme.example/acme\" title=\"acme\">Globex tools</a></p>",
                html("<p>Acme sells <a href=\"https://acme.example/acme\" title=\"acme\">Acme tools</a></p>", "acme", "Globex"));
    }

    @Test
    public void richTextLeavesCommentsScriptsAndStylesAlone() {
        assertEquals("<!-- acme --><script>var acme = 1;</script><style>.acme{}</style><p>Globex</p>",
                html("<!-- acme --><script>var acme = 1;</script><style>.acme{}</style><p>Acme</p>", "acme", "Globex"));
    }

    @Test
    public void richTextReadsACommentWithoutItsEndAsRunningToTheEnd() {
        assertEquals("<p>Globex</p><!-- acme > Acme", html("<p>Acme</p><!-- acme > Acme", "acme", "Globex"));
    }

    @Test(timeout = 5000)
    public void countsTheOccurrencesOfALongRichTextQuickly() {
        String notes = "<p>Acme</p>" + "<!-- note >".repeat(100_000);
        assertEquals(1, TextReplacer.count(notes, "acme", "Globex", TextReplacer.Mode.CASE_INSENSITIVE, true, false,
                TextFields.Kind.HTML, new TextReplacer.RegexBudget()));
        String list = "<p>" + "Acme;".repeat(200_000) + "</p>";
        assertEquals(200_000, TextReplacer.count(list, "acme", "Globex", TextReplacer.Mode.CASE_INSENSITIVE, true, false,
                TextFields.Kind.HTML, new TextReplacer.RegexBudget()));
    }

    @Test
    public void richTextEscapesTheReplacementAndMatchesEscapedTerms() {
        assertEquals("<p>Tom &amp; Jerry &lt;b&gt;</p>", html("<p>Tom and Jerry &lt;b&gt;</p>", "and", "&"));
        assertEquals("<p>Tom or Jerry</p>", html("<p>Tom &amp; Jerry</p>", "&", "or"));
        assertEquals("<p>&lt;script&gt;</p>", html("<p>x</p>", "x", "<script>"));
    }

    @Test
    public void aMatchNeverStartsOrEndsInsideACharacterReference() {
        TextReplacer.Result result = TextReplacer.apply("<p>L&#39;agence a 39 ans.</p>", "39", "40", TextReplacer.Mode.CASE_INSENSITIVE,
                TextFields.Kind.HTML);
        assertEquals("<p>L&#39;agence a 40 ans.</p>", result.getValue());
        assertEquals(1, result.getOccurrences());
        assertEquals("<p>a&nbsp;b &#x27;27 c</p>", html("<p>a&nbsp;b &#x27;27 c</p>", "nbsp", "x"));
        assertEquals("<p>a&nbsp;b &#x27;x c</p>", html("<p>a&nbsp;b &#x27;27 c</p>", "27", "x"));
        assertEquals(0, occurrences("<p>L&#39;agence</p>", "#39", TextReplacer.Mode.EXACT_MATCH, TextFields.Kind.HTML));
        // A regular expression neither
        assertEquals("<p>L&#39;agence a NN ans</p>",
                TextReplacer.replace("<p>L&#39;agence a 39 ans</p>", "\\d+", "NN", TextReplacer.Mode.REGEX, TextFields.Kind.HTML));
        assertEquals("<p>a&amp;b</p>", TextReplacer.replace("<p>a&amp;b</p>", "&|;", "_", TextReplacer.Mode.REGEX, TextFields.Kind.HTML));
    }

    @Test
    public void aMatchMayHoldAWholeCharacterReference() {
        // "&" is written "&amp;": the term matches the whole reference
        assertEquals("<p>Tom and Jerry</p>", html("<p>Tom &amp; Jerry</p>", "&", "and"));
        assertEquals("<p>L'agence</p>", TextReplacer.replace("<p>L&#39;agence</p>", "&#39;", "'", TextReplacer.Mode.REGEX, TextFields.Kind.HTML));
        assertEquals("<p>Lxagence</p>", TextReplacer.replace("<p>L&#39;agence</p>", "L&#39;", "Lx", TextReplacer.Mode.REGEX, TextFields.Kind.HTML));
    }

    @Test
    public void plainTextHasNoCharacterReference() {
        assertEquals("L&#40;agence", plain("L&#39;agence", "39", "40", TextReplacer.Mode.CASE_INSENSITIVE));
    }

    @Test
    public void aGreaterThanSignInAQuotedAttributeValueBelongsToTheTag() {
        String link = "<a title=\"a > b\" href=\"/sites/digitall/home/about/history.html\">";
        assertEquals("<p>Our " + link + "leadership</a> agency.</p>", html("<p>Our " + link + "history</a> agency.</p>", "history", "leadership"));
        String image = "<img alt = 'a > history' src='/files/{workspace}/sites/digitall/files/history.png'>";
        assertEquals(image + "<p>leadership</p>", html(image + "<p>history</p>", "history", "leadership"));
    }

    @Test
    public void aTagWithoutQuotesEndsAtItsFirstGreaterThanSign() {
        assertEquals("<a href=/history>leadership</a> x > leadership",
                html("<a href=/history>history</a> x > history", "history", "leadership"));
        // A quote that follows no '=' opens no value
        assertEquals("<p data-note=it's>leadership's</p>", html("<p data-note=it's>history's</p>", "history", "leadership"));
    }

    @Test
    public void anAttributeValueWithoutItsClosingQuoteRunsToTheEnd() {
        assertEquals("<p>leadership</p><a title=\"history>history", html("<p>history</p><a title=\"history>history", "history", "leadership"));
    }

    @Test
    public void aLessThanSignThatNothingClosesIsText() {
        assertEquals("leadership < 5", html("history < 5", "history", "leadership"));
    }

    @Test
    public void scriptAndStyleEndAtTheirEndTagOnly() {
        String script = "<script>var s = \"a<b\"; if (x > 1) { s = \"c>d history\"; }</script>";
        assertEquals(script + "<p>leadership</p>", html(script + "<p>history</p>", "history", "leadership"));
        String style = "<STYLE>p[title=\"a>b\"] { content: 'history' }</style>";
        assertEquals(style + "<p>leadership</p>", html(style + "<p>history</p>", "history", "leadership"));
    }

    @Test
    public void theLinksAndImagesJahiaStoresStayAsTheyAre() {
        String stored = "<p>Read our <a href=\"##cms-context##/{mode}/{lang}/##ref:link1##.html\" title=\"ref page\">ref</a>.</p>"
                + "<p><img alt=\"ref\" src=\"##doc-context##/{workspace}/##ref:link2##\" /></p>";
        assertEquals(stored.replace(">ref<", ">link<"), html(stored, "ref", "link"));
        assertEquals(stored, html(stored, "link1", "link2"));
        assertEquals(stored, html(stored, "context", "x"));
    }

    @Test
    public void richTextWithoutMarkupIsText() {
        assertEquals("Globex", html("acme", "acme", "Globex"));
    }

    @Test
    public void plainModes() {
        assertEquals("Globex and Globex", plain("Acme and acme", "acme", "Globex", TextReplacer.Mode.CASE_INSENSITIVE));
        assertEquals("Acme and Globex", plain("Acme and acme", "acme", "Globex", TextReplacer.Mode.EXACT_MATCH));
        assertEquals("w1-w2", plain("v1-v2", "v(\\d)", "w$1", TextReplacer.Mode.REGEX));
        assertEquals("cost $5", plain("cost X", "x", "$5", TextReplacer.Mode.CASE_INSENSITIVE));
    }

    // A backreference disables the JDK's loop memoization: about 30 s on JDK 11 without the deadline
    private static final String SLOW_TEXT = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!";
    private static final String SLOW_REGEX = "(a+)+\\1b";

    private static String regex(String value, String term, TextReplacer.RegexBudget budget) {
        return TextReplacer.apply(value, term, "x", TextReplacer.Mode.REGEX, TextFields.Kind.PLAIN, budget).getValue();
    }

    @Test(expected = TextReplacer.RegexTimeoutException.class, timeout = 5000)
    public void catastrophicRegexStopsAtTheDeadline() {
        regex(SLOW_TEXT, SLOW_REGEX, new TextReplacer.RegexBudget(100, 1000));
    }

    @Test
    public void regexWithinTheDeadlineReplaces() {
        assertEquals("x-x", regex("a1-a2", "a\\d", new TextReplacer.RegexBudget(100, 100)));
    }

    private static String timeoutMessage(String value, String term, TextReplacer.RegexBudget budget) {
        try {
            regex(value, term, budget);
            return null;
        } catch (TextReplacer.RegexTimeoutException e) {
            return e.getMessage();
        }
    }

    @Test(timeout = 5000)
    public void theValuesOfACallShareTheirTime() {
        TextReplacer.RegexBudget budget = new TextReplacer.RegexBudget(100, 250);
        String perValue = "The regular expression took longer than 100 ms on one value";
        String perCall = "The regular expression took longer than 250 ms on the values of this call";
        assertEquals(perValue, timeoutMessage(SLOW_TEXT, SLOW_REGEX, budget));
        // Each value spends at least 100 ms, so the third one at the latest stops at the end of the call's time
        String second = timeoutMessage(SLOW_TEXT, SLOW_REGEX, budget);
        if (perValue.equals(second)) {
            assertEquals(perCall, timeoutMessage(SLOW_TEXT, SLOW_REGEX, budget));
        } else {
            assertEquals(perCall, second);
        }
        assertEquals("the call has no time left", perCall, timeoutMessage("a1-a2", "a\\d", budget));
    }

    @Test
    public void nothingToReplace() {
        assertNull(plain(null, "a", "b", TextReplacer.Mode.CASE_INSENSITIVE));
        assertEquals("abc", plain("abc", "", "x", TextReplacer.Mode.CASE_INSENSITIVE));
        assertEquals("ac", plain("abc", "b", null, TextReplacer.Mode.CASE_INSENSITIVE));
    }

    private static int occurrences(String value, String term, TextReplacer.Mode mode, TextFields.Kind kind) {
        return TextReplacer.apply(value, term, "x", mode, kind).getOccurrences();
    }

    @Test
    public void countsTheOccurrencesItReplacesInTheirMode() {
        assertEquals(3, occurrences("Acme, acme and ACME", "acme", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.PLAIN));
        assertEquals(1, occurrences("Acme, acme and ACME", "acme", TextReplacer.Mode.EXACT_MATCH, TextFields.Kind.PLAIN));
        assertEquals(2, occurrences("v1-v2", "v\\d", TextReplacer.Mode.REGEX, TextFields.Kind.PLAIN));
        // Matches do not overlap, as in the replacement
        assertEquals(2, occurrences("aaaa", "aa", TextReplacer.Mode.EXACT_MATCH, TextFields.Kind.PLAIN));
        assertEquals("$5 or $5", TextReplacer.apply("A or a", "a", "$5", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.PLAIN).getValue());
        assertEquals("cost $5", plain("cost X", "X", "$5", TextReplacer.Mode.EXACT_MATCH));
    }

    @Test
    public void countsTheOccurrencesOfTheTextOfRichTextOnly() {
        String value = "<!-- acme --><p class=\"acme\">Acme <a href=\"/acme\">acme</a></p><script>acme()</script><p>ACME &amp; co</p>";
        TextReplacer.Result result = TextReplacer.apply(value, "acme", "Globex", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.HTML);
        assertEquals(3, result.getOccurrences());
        assertEquals("<!-- acme --><p class=\"acme\">Globex <a href=\"/acme\">Globex</a></p><script>acme()</script><p>Globex &amp; co</p>",
                result.getValue());
        assertEquals(1, occurrences("<p>Tom &amp; Jerry</p>", "&", TextReplacer.Mode.EXACT_MATCH, TextFields.Kind.HTML));
    }

    @Test
    public void countsOnlyTheOccurrencesTheReplacementChanges() {
        TextReplacer.Result caseFix = TextReplacer.apply("Acme and acme", "acme", "Acme", TextReplacer.Mode.CASE_INSENSITIVE,
                TextFields.Kind.PLAIN);
        assertEquals("Acme and Acme", caseFix.getValue());
        assertEquals(1, caseFix.getOccurrences());
        assertEquals(0, TextReplacer.apply("Acme", "acme", "Acme", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.PLAIN).getOccurrences());
        assertEquals(1, TextReplacer.apply("v1-w2", "(v|w)(\\d)", "v$2", TextReplacer.Mode.REGEX, TextFields.Kind.PLAIN).getOccurrences());
        assertEquals(0, TextReplacer.apply("<p>Tom &amp; Jerry</p>", "&", "&", TextReplacer.Mode.EXACT_MATCH, TextFields.Kind.HTML)
                .getOccurrences());
    }

    @Test
    public void countsNothingWhenNothingMatches() {
        assertEquals(0, occurrences("abc", "z", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.PLAIN));
        assertEquals(0, occurrences(null, "a", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.PLAIN));
        assertEquals(0, occurrences("abc", "", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.PLAIN));
        assertEquals(0, occurrences("<p class=\"z\">abc</p>", "z", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.HTML));
    }

    @Test
    public void aReplacementMayDoubleALongValue() {
        assertEquals(40_000, plain("e".repeat(20_000), "e", "ee", TextReplacer.Mode.CASE_INSENSITIVE).length());
    }

    @Test(expected = TextReplacer.ValueTooLongException.class)
    public void aReplacementThatMoreThanDoublesALongValueFails() {
        plain("e".repeat(20_000), "e", "eee", TextReplacer.Mode.CASE_INSENSITIVE);
    }

    @Test
    public void aReplacementMayAddTheAllowedCharactersToAShortValue() {
        String replacement = "x".repeat(TextReplacer.MAX_ADDED_CHARACTERS + 4);
        assertEquals(TextReplacer.MAX_ADDED_CHARACTERS + 4, plain("Acme", "Acme", replacement, TextReplacer.Mode.EXACT_MATCH).length());
    }

    @Test(expected = TextReplacer.ValueTooLongException.class)
    public void aReplacementThatAddsMoreToAShortValueFails() {
        plain("Acme", "Acme", "x".repeat(TextReplacer.MAX_ADDED_CHARACTERS + 5), TextReplacer.Mode.EXACT_MATCH);
    }

    @Test
    public void theLengthCountsTheTextAfterTheLastOccurrence() {
        // "Acme" and 19,996 more characters: 40,000 at most after the replacement
        String value = "Acme" + "-".repeat(19_996);
        assertEquals(40_000, plain(value, "Acme", "x".repeat(20_004), TextReplacer.Mode.EXACT_MATCH).length());
        try {
            plain(value, "Acme", "x".repeat(20_005), TextReplacer.Mode.EXACT_MATCH);
            fail("40,001 characters");
        } catch (TextReplacer.ValueTooLongException e) {
            assertEquals("The replacement would make a value longer than 40000 characters", e.getMessage());
        }
    }

    private static int count(String value, String term, String replacement, TextReplacer.Mode mode, TextFields.Kind kind) {
        return TextReplacer.count(value, term, replacement, mode, kind, new TextReplacer.RegexBudget());
    }

    @Test
    public void theCountIsTheOccurrencesThatTheReplacementCounts() {
        Object[][] cases = {
                {"Acme, acme and ACME", "acme", "Globex", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.PLAIN},
                {"Acme and acme", "acme", "Acme", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.PLAIN},
                {"Acme", "acme", "Acme", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.PLAIN},
                {"aaaa", "aa", "a", TextReplacer.Mode.EXACT_MATCH, TextFields.Kind.PLAIN},
                {"cost X", "X", "$5", TextReplacer.Mode.EXACT_MATCH, TextFields.Kind.PLAIN},
                {"v1-w2", "(v|w)(\\d)", "v$2", TextReplacer.Mode.REGEX, TextFields.Kind.PLAIN},
                {"v1-v2", "v(\\d)", "v$1", TextReplacer.Mode.REGEX, TextFields.Kind.PLAIN},
                {"<!-- acme --><p class=\"acme\">Acme <a href=\"/acme\">acme</a></p><script>acme()</script><p>ACME &amp; co</p>",
                        "acme", "Globex", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.HTML},
                {"<p>Tom &amp; Jerry</p>", "&", "&", TextReplacer.Mode.EXACT_MATCH, TextFields.Kind.HTML},
                {"<p>L&#39;agence a 39 ans.</p>", "39", "40", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.HTML},
                {"<p>abc</p>", "z", "y", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.HTML},
                {null, "a", "b", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.PLAIN}
        };
        for (Object[] c : cases) {
            String value = (String) c[0];
            String term = (String) c[1];
            String replacement = (String) c[2];
            TextReplacer.Mode mode = (TextReplacer.Mode) c[3];
            TextFields.Kind kind = (TextFields.Kind) c[4];
            assertEquals(value + " / " + term, TextReplacer.apply(value, term, replacement, mode, kind).getOccurrences(),
                    count(value, term, replacement, mode, kind));
        }
    }

    @Test
    public void theCountFailsWhereTheReplacementIsTooLong() {
        assertEquals(20_000, count("e".repeat(20_000), "e", "ee", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.PLAIN));
        String value = "Acme" + "-".repeat(19_996);
        assertEquals(1, count(value, "Acme", "x".repeat(20_004), TextReplacer.Mode.EXACT_MATCH, TextFields.Kind.PLAIN));
        try {
            count(value, "Acme", "x".repeat(20_005), TextReplacer.Mode.EXACT_MATCH, TextFields.Kind.PLAIN);
            fail("40,001 characters");
        } catch (TextReplacer.ValueTooLongException e) {
            assertEquals("The replacement would make a value longer than 40000 characters", e.getMessage());
        }
        try {
            count("<p>" + "e".repeat(20_000) + "</p>", "e", "&", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.HTML);
            fail("five characters for each e");
        } catch (TextReplacer.ValueTooLongException e) {
            assertEquals("The replacement would make a value longer than 40014 characters", e.getMessage());
        }
        try {
            count("e".repeat(20_000), "(e)", "$1$1$1", TextReplacer.Mode.REGEX, TextFields.Kind.PLAIN);
            fail("three characters for each e");
        } catch (TextReplacer.ValueTooLongException e) {
            assertEquals("The replacement would make a value longer than 40000 characters", e.getMessage());
        }
    }

    @Test(expected = TextReplacer.RegexTimeoutException.class, timeout = 5000)
    public void theCountStopsASlowRegularExpression() {
        TextReplacer.count(SLOW_TEXT, SLOW_REGEX, "x", TextReplacer.Mode.REGEX, TextFields.Kind.PLAIN, new TextReplacer.RegexBudget(100, 1000));
    }

    @Test(expected = TextReplacer.ValueTooLongException.class)
    public void richTextCountsTheReplacementAsWritten() {
        // "&" is written "&amp;": five characters for each "e"
        html("<p>" + "e".repeat(20_000) + "</p>", "e", "&");
    }

    private static final String PLAIN_CASES = "Dwarves, DWARVES and dwarves";
    private static final String RICH_CASES = "<p>Dwarves <strong>DWARVES</strong> dwarves</p>";

    // The replacement in the case of each occurrence, the editor's option "Keep original case"
    private static TextReplacer.Result keepingCase(String value, String term, String replacement, TextReplacer.Mode mode, TextFields.Kind kind) {
        return TextReplacer.apply(value, term, replacement, mode, false, true, kind, new TextReplacer.RegexBudget());
    }

    private static String keepingCase(String value, String term, String replacement, TextFields.Kind kind) {
        return keepingCase(value, term, replacement, TextReplacer.Mode.CASE_INSENSITIVE, kind).getValue();
    }

    @Test
    public void writesTheReplacementAsTypedByDefault() {
        assertEquals("elves, elves and elves", TextReplacer.replace(PLAIN_CASES, "dwarves", "elves", TextReplacer.Mode.CASE_INSENSITIVE,
                TextFields.Kind.PLAIN));
        assertEquals("<p>Elves <strong>Elves</strong> Elves</p>", TextReplacer.replace(RICH_CASES, "dwarves", "Elves",
                TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.HTML));
        TextReplacer.Result asTyped = TextReplacer.apply(PLAIN_CASES, "dwarves", "wood elves", TextReplacer.Mode.CASE_INSENSITIVE, false, false,
                TextFields.Kind.PLAIN, new TextReplacer.RegexBudget());
        assertEquals("wood elves, wood elves and wood elves", asTyped.getValue());
        assertEquals(3, asTyped.getOccurrences());
    }

    @Test
    public void keepsTheCaseOfEachOccurrenceInPlainAndRichText() {
        assertEquals("Elves, ELVES and elves", keepingCase(PLAIN_CASES, "dwarves", "elves", TextFields.Kind.PLAIN));
        assertEquals("<p>Elves <strong>ELVES</strong> elves</p>", keepingCase(RICH_CASES, "dwarves", "elves", TextFields.Kind.HTML));
        // A lower-case occurrence takes the replacement in lower case, whatever its typed case
        assertEquals("Elves, ELVES and elves", keepingCase(PLAIN_CASES, "dwarves", "Elves", TextFields.Kind.PLAIN));
        assertEquals("jahia and Jahia, JAHIA", keepingCase("acme and Acme, ACME", "acme", "Jahia", TextFields.Kind.PLAIN));
        // Any other occurrence takes the replacement as typed
        assertEquals("Elves and Elves", keepingCase("dWARVES and DwArVeS", "dwarves", "Elves", TextFields.Kind.PLAIN));
        // The case of an occurrence in rich text ignores its character references
        assertEquals("<p>BARNES &amp; NOBLE</p>", keepingCase("<p>AT&amp;T</p>", "at&t", "Barnes & Noble", TextFields.Kind.HTML));
        assertEquals(3, keepingCase(RICH_CASES, "dwarves", "elves", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.HTML).getOccurrences());
    }

    @Test
    public void keepsTheCaseOfEachOccurrenceForAReplacementOfSeveralWords() {
        assertEquals("Wood elves, WOOD ELVES and wood elves", keepingCase(PLAIN_CASES, "dwarves", "wood elves", TextFields.Kind.PLAIN));
        // A capital first letter leaves the rest as typed
        assertEquals("Wood Elves, WOOD ELVES and wood elves", keepingCase(PLAIN_CASES, "dwarves", "Wood Elves", TextFields.Kind.PLAIN));
        assertEquals("<p>High-elves <strong>HIGH-ELVES</strong> high-elves</p>", keepingCase(RICH_CASES, "dwarves", "high-elves",
                TextFields.Kind.HTML));
    }

    @Test
    public void writesAReplacementThatOnlyChangesTheCaseAsTyped() {
        assertEquals("deathless, deathless and deathless", keepingCase("Deathless, DEATHLESS and deathless", "Deathless", "deathless",
                TextFields.Kind.PLAIN));
        assertEquals(2, keepingCase("Deathless, DEATHLESS and deathless", "Deathless", "deathless", TextReplacer.Mode.CASE_INSENSITIVE,
                TextFields.Kind.PLAIN).getOccurrences());
        assertEquals("<p>Deathless <strong>Deathless</strong></p>", TextReplacer.replace("<p>deathless <strong>DEATHLESS</strong></p>",
                "deathless", "Deathless", TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.HTML));
    }

    @Test
    public void writesTheReplacementAsTypedWithMatchCaseOrARegularExpression() {
        assertEquals("elves, DWARVES and dwarves", keepingCase(PLAIN_CASES, "Dwarves", "elves", TextReplacer.Mode.EXACT_MATCH,
                TextFields.Kind.PLAIN).getValue());
        assertEquals("<p>elves <strong>DWARVES</strong> dwarves</p>", keepingCase(RICH_CASES, "Dwarves", "elves", TextReplacer.Mode.EXACT_MATCH,
                TextFields.Kind.HTML).getValue());
        assertEquals("elves, elves and elves", keepingCase(PLAIN_CASES, "(?i)dwarves", "elves", TextReplacer.Mode.REGEX,
                TextFields.Kind.PLAIN).getValue());
    }

    @Test
    public void countsTheOccurrencesAsTheReplacementInTheirCaseChangesThem() {
        assertEquals(3, TextReplacer.count(PLAIN_CASES, "dwarves", "elves", TextReplacer.Mode.CASE_INSENSITIVE, false, true,
                TextFields.Kind.PLAIN, new TextReplacer.RegexBudget()));
        assertEquals(2, TextReplacer.count("Deathless, DEATHLESS and deathless", "Deathless", "deathless", TextReplacer.Mode.CASE_INSENSITIVE,
                false, true, TextFields.Kind.PLAIN, new TextReplacer.RegexBudget()));
    }

    @Test
    public void keepsTheCaseOfEachWholeWord() {
        assertEquals("Orc-friend, elves and ORC", TextReplacer.apply("Elf-friend, elves and ELF", "elf", "orc", TextReplacer.Mode.CASE_INSENSITIVE,
                true, true, TextFields.Kind.PLAIN, new TextReplacer.RegexBudget()).getValue());
    }

    private static TextReplacer.Result wholeWords(String value, String term, String replacement, TextReplacer.Mode mode, TextFields.Kind kind) {
        return TextReplacer.apply(value, term, replacement, mode, true, false, kind, new TextReplacer.RegexBudget());
    }

    @Test
    public void leavesAnOccurrenceInsideALongerWordWithWholeWords() {
        TextReplacer.Result result = wholeWords("The Dwarves, a dwarve, dwarve's axe, dwarve_2", "dwarve", "dwarf",
                TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.PLAIN);
        assertEquals("The Dwarves, a dwarf, dwarf's axe, dwarve_2", result.getValue());
        assertEquals(2, result.getOccurrences());
        assertEquals("orc-friend, elves", wholeWords("Elf-friend, elves", "elf", "orc", TextReplacer.Mode.CASE_INSENSITIVE,
                TextFields.Kind.PLAIN).getValue());
        // A combining accent belongs to the word
        assertEquals(0, TextReplacer.count("cafe\u0301", "cafe", "y", TextReplacer.Mode.EXACT_MATCH, true, false, TextFields.Kind.PLAIN,
                new TextReplacer.RegexBudget()));
        // A candidate inside a word does not hide the whole word that overlaps it
        assertEquals("xaa X", wholeWords("xaa aa a", "aa a", "X", TextReplacer.Mode.EXACT_MATCH, TextFields.Kind.PLAIN).getValue());
        // A term that starts or ends with a separator needs no word boundary on that side
        assertEquals("a.Xc", wholeWords("a.b c", "b ", "X", TextReplacer.Mode.EXACT_MATCH, TextFields.Kind.PLAIN).getValue());
        assertEquals("x-y x-y v2x", wholeWords("v1 v1 v2x", "v\\d", "x-y", TextReplacer.Mode.REGEX, TextFields.Kind.PLAIN).getValue());
    }

    @Test
    public void readsACharacterReferenceForALetterAsPartOfTheWordWithWholeWords() {
        assertEquals("<p>Caf&eacute; and bar&nbsp;bar</p>", wholeWords("<p>Caf&eacute; and Caf&nbsp;caf</p>", "caf", "bar",
                TextReplacer.Mode.CASE_INSENSITIVE, TextFields.Kind.HTML).getValue());
        assertEquals("<p>&eacute;t&eacute; ete</p>", wholeWords("<p>&eacute;t&eacute; ete</p>", "t", "x", TextReplacer.Mode.CASE_INSENSITIVE,
                TextFields.Kind.HTML).getValue());
        assertEquals("<p>L&#39;X</p>", wholeWords("<p>L&#39;agence</p>", "agence", "X", TextReplacer.Mode.CASE_INSENSITIVE,
                TextFields.Kind.HTML).getValue());
        // A tag ends a word
        assertEquals("<p>dwarve</p>ves", wholeWords("<p>Dwarf</p>ves", "dwarf", "dwarve", TextReplacer.Mode.CASE_INSENSITIVE,
                TextFields.Kind.HTML).getValue());
    }
}
