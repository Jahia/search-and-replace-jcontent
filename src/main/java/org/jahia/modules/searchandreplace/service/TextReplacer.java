package org.jahia.modules.searchandreplace.service;

import java.util.BitSet;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Replaces a term in a text value. Plain text is replaced as a whole; rich text is split into markup
 * and text, and only the text between tags is replaced, so attributes (links, image sources, classes),
 * comments and the content of {@code script} and {@code style} elements are never changed. A {@code >}
 * inside a quoted attribute value belongs to its tag. In rich text, a match never starts or ends inside a
 * character reference such as {@code &#39;}.
 * A regular expression runs for at most {@link #REGEX_TIMEOUT_MILLIS} on one value, and for at most
 * {@link #REGEX_CALL_TIMEOUT_MILLIS} over all the values that share a {@link RegexBudget}, so a pattern with
 * catastrophic backtracking fails with {@link RegexTimeoutException} instead of holding the thread.
 * A replacement may at most double a value, or add {@link #MAX_ADDED_CHARACTERS} characters to a
 * shorter one; past that it fails with {@link ValueTooLongException}.
 * Stateless and thread-safe.
 */
public final class TextReplacer {

    /**
     * How the term is matched.
     */
    public enum Mode {
        /** The exact characters of the term. */
        EXACT_MATCH,
        /** The term, ignoring case. */
        CASE_INSENSITIVE,
        /** The term is a Java regular expression; the replacement may use group references. */
        REGEX
    }

    /** Time a regular expression may run on one value. */
    public static final long REGEX_TIMEOUT_MILLIS = 2000;

    /** Time a regular expression may run over all the values of one call. */
    public static final long REGEX_CALL_TIMEOUT_MILLIS = 10_000;

    /**
     * Thrown when a regular expression runs longer than its {@link RegexBudget} allows, on one value or over
     * the values of a call.
     */
    public static final class RegexTimeoutException extends RuntimeException {
        private static final long serialVersionUID = 1L;

        RegexTimeoutException(String message) {
            super(message);
        }
    }

    /**
     * The time a regular expression may still run in one call: at most {@link #REGEX_TIMEOUT_MILLIS} on one
     * value, and {@link #REGEX_CALL_TIMEOUT_MILLIS} over all the values replaced with this budget. Create one
     * per call; not thread-safe.
     */
    public static final class RegexBudget {
        private final long valueMillis;
        private final long callMillis;
        private long remainingNanos;

        /** A budget of {@link #REGEX_TIMEOUT_MILLIS} per value and {@link #REGEX_CALL_TIMEOUT_MILLIS} in all. */
        public RegexBudget() {
            this(REGEX_TIMEOUT_MILLIS, REGEX_CALL_TIMEOUT_MILLIS);
        }

        RegexBudget(long valueMillis, long callMillis) {
            this.valueMillis = valueMillis;
            this.callMillis = callMillis;
            this.remainingNanos = callMillis * 1_000_000L;
        }

        /** The deadline of a value whose replacement starts at {@code start}, a {@link System#nanoTime()}. */
        private Deadline deadlineFrom(long start) {
            long valueNanos = valueMillis * 1_000_000L;
            if (remainingNanos < valueNanos) {
                return new Deadline(start + remainingNanos,
                        "The regular expression took longer than " + callMillis + " ms on the values of this call");
            }
            return new Deadline(start + valueNanos, "The regular expression took longer than " + valueMillis + " ms on one value");
        }

        private void spend(long nanos) {
            remainingNanos -= nanos;
        }
    }

    /** The {@link System#nanoTime()} past which a regular expression fails, with the message of that failure. */
    private static final class Deadline {
        private final long nanoTime;
        private final String message;

        private Deadline(long nanoTime, String message) {
            this.nanoTime = nanoTime;
            this.message = message;
        }

        private void check() {
            if (System.nanoTime() > nanoTime) {
                throw new RegexTimeoutException(message);
            }
        }
    }

    /** Characters a replacement may add to a value shorter than this; a longer value may at most double. */
    public static final int MAX_ADDED_CHARACTERS = 10_000;

    /**
     * Thrown when a replacement would make a value longer than {@link #maxLength(String)} allows.
     */
    public static final class ValueTooLongException extends RuntimeException {
        private static final long serialVersionUID = 1L;

        ValueTooLongException(long maxLength) {
            super("The replacement would make a value longer than " + maxLength + " characters");
        }
    }

    private static final String COMMENT_START = "<!--";
    private static final String COMMENT_END = "-->";
    private static final Pattern CHARACTER_REFERENCE = Pattern.compile("&(?:#[0-9]+|#[xX][0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);");
    private static final Pattern RAW_TEXT_OPENING = Pattern.compile("^<(script|style)\\b", Pattern.CASE_INSENSITIVE);

    /**
     * A value after the replacement, and how many occurrences of the term the replacement changed in it.
     */
    public static final class Result {
        private final String value;
        private final int occurrences;

        Result(String value, int occurrences) {
            this.value = value;
            this.occurrences = occurrences;
        }

        /** @return the new value, equal to the current value when nothing matched */
        public String getValue() {
            return value;
        }

        /**
         * @return the occurrences of the term whose replacement differs from them: in rich text, those in the text
         * between tags only
         */
        public int getOccurrences() {
            return occurrences;
        }
    }

    private TextReplacer() {
    }

    /**
     * Replaces every occurrence of the term in the value.
     *
     * @param value       the current value, may be {@code null}
     * @param term        the term to find; an empty term changes nothing
     * @param replacement the replacement, {@code null} is an empty string
     * @param mode        how the term is matched
     * @param kind        whether the value is plain text or rich text
     * @return the new value, equal to {@code value} when nothing matched
     */
    public static String replace(String value, String term, String replacement, Mode mode, TextFields.Kind kind) {
        return apply(value, term, replacement, mode, kind).getValue();
    }

    /**
     * Replaces every occurrence of the term in the value, and counts the occurrences it changed, with a
     * {@link RegexBudget} of its own.
     *
     * @param value       the current value, may be {@code null}
     * @param term        the term to find; an empty term changes nothing
     * @param replacement the replacement, {@code null} is an empty string
     * @param mode        how the term is matched
     * @param kind        whether the value is plain text or rich text
     * @return the new value and the number of occurrences changed, 0 when nothing changed
     */
    public static Result apply(String value, String term, String replacement, Mode mode, TextFields.Kind kind) {
        return apply(value, term, replacement, mode, kind, new RegexBudget());
    }

    /**
     * Replaces every occurrence of the term in the value, and counts the occurrences it changed. The time the
     * replacement takes is spent from {@code budget}, which the other values of the call share.
     *
     * @param budget the time a regular expression may still run in this call
     * @return the new value and the number of occurrences changed, 0 when nothing changed
     * @see #apply(String, String, String, Mode, TextFields.Kind)
     */
    public static Result apply(String value, String term, String replacement, Mode mode, TextFields.Kind kind, RegexBudget budget) {
        if (value == null || term == null || term.isEmpty()) {
            return new Result(value, 0);
        }
        long start = System.nanoTime();
        try {
            return replaceValue(value, term, replacement, mode, kind, budget.deadlineFrom(start));
        } finally {
            budget.spend(System.nanoTime() - start);
        }
    }

    private static Result replaceValue(String value, String term, String replacement, Mode mode, TextFields.Kind kind, Deadline deadline) {
        String safeReplacement = replacement == null ? "" : replacement;
        long maxLength = maxLength(value);
        StringBuilder result = new StringBuilder(value.length());
        if (kind != TextFields.Kind.HTML) {
            int occurrences = replaceText(value, term, safeReplacement, mode, deadline, maxLength, null, result);
            return new Result(checkLength(result, maxLength).toString(), occurrences);
        }

        // In HTML text, '&', '<' and '>' are written as entities: match and insert them the same way.
        String htmlTerm = mode == Mode.REGEX ? term : escapeText(term);
        String htmlReplacement = mode == Mode.REGEX ? safeReplacement : escapeText(safeReplacement);

        int occurrences = 0;
        int cursor = 0;
        String rawTextElement = null;
        while (true) {
            // In a script or style element, only its end tag is markup
            int start = rawTextElement == null ? value.indexOf('<', cursor) : indexOfEndTag(value, rawTextElement, cursor);
            int end = start < 0 ? -1 : markupEnd(value, start);
            if (end < 0) {
                break;
            }
            occurrences += replaceOutsideRawText(value.substring(cursor, start), rawTextElement, htmlTerm, htmlReplacement, mode, deadline,
                    maxLength, result);
            String tag = value.substring(start, end);
            result.append(tag);
            rawTextElement = nextRawTextElement(rawTextElement, tag);
            cursor = end;
        }
        occurrences += replaceOutsideRawText(value.substring(cursor), rawTextElement, htmlTerm, htmlReplacement, mode, deadline, maxLength, result);
        return new Result(checkLength(result, maxLength).toString(), occurrences);
    }

    /**
     * The end of the comment or tag that opens at {@code start}, past its {@code >}; the end of the value when an
     * attribute value of the tag has no closing quote; -1 when nothing closes it, so the {@code <} is text.
     */
    private static int markupEnd(String html, int start) {
        if (html.startsWith(COMMENT_START, start)) {
            int end = html.indexOf(COMMENT_END, start + COMMENT_START.length());
            if (end >= 0) {
                return end + COMMENT_END.length();
            }
        }
        int i = start + 1;
        while (i < html.length()) {
            char c = html.charAt(i);
            if (c == '>') {
                return i + 1;
            }
            i = c == '=' ? afterAttributeValue(html, i + 1) : i + 1;
            if (i < 0) {
                return html.length();
            }
        }
        return -1;
    }

    /**
     * Where the tag goes on after the value of an attribute, whose {@code =} ends just before {@code from}: past
     * the closing quote of a quoted value, at {@code from} for a value without quotes; -1 when the closing quote is
     * missing.
     */
    private static int afterAttributeValue(String html, int from) {
        int i = from;
        while (i < html.length() && Character.isWhitespace(html.charAt(i))) {
            i++;
        }
        if (i == html.length() || (html.charAt(i) != '"' && html.charAt(i) != '\'')) {
            return from;
        }
        int close = html.indexOf(html.charAt(i), i + 1);
        return close < 0 ? -1 : close + 1;
    }

    /** The index of the end tag of the element, {@code </script} for {@code script}, at or after {@code from}; -1 if none. */
    private static int indexOfEndTag(String html, String element, int from) {
        String endTag = "</" + element;
        for (int i = html.indexOf('<', from); i >= 0; i = html.indexOf('<', i + 1)) {
            if (html.regionMatches(true, i, endTag, 0, endTag.length())) {
                return i;
            }
        }
        return -1;
    }

    /**
     * The longest value a replacement may make of this one: twice its length, or its length and
     * {@link #MAX_ADDED_CHARACTERS} when it is shorter than that.
     */
    static long maxLength(String value) {
        return value.length() + (long) Math.max(value.length(), MAX_ADDED_CHARACTERS);
    }

    private static StringBuilder checkLength(StringBuilder result, long maxLength) {
        if (result.length() > maxLength) {
            throw new ValueTooLongException(maxLength);
        }
        return result;
    }

    // The content of a script or style element is copied as it is
    private static int replaceOutsideRawText(String text, String rawTextElement, String term, String replacement, Mode mode, Deadline deadline,
                                             long maxLength, StringBuilder result) {
        if (rawTextElement != null) {
            result.append(text);
            return 0;
        }
        return replaceText(text, term, replacement, mode, deadline, maxLength, insideCharacterReferences(text), result);
    }

    /** The positions strictly inside the character references of HTML text, such as those of "#39" in "&#39;". */
    private static BitSet insideCharacterReferences(String text) {
        BitSet inside = new BitSet(text.length());
        Matcher reference = CHARACTER_REFERENCE.matcher(text);
        while (reference.find()) {
            inside.set(reference.start() + 1, reference.end());
        }
        return inside;
    }

    private static String nextRawTextElement(String current, String tag) {
        if (current != null) {
            return tag.toLowerCase(Locale.ROOT).startsWith("</" + current) ? null : current;
        }
        Matcher opening = RAW_TEXT_OPENING.matcher(tag);
        return opening.find() && !tag.endsWith("/>") ? opening.group(1).toLowerCase(Locale.ROOT) : null;
    }

    /**
     * Appends the text, with each occurrence of the term replaced, to the result, as {@link Matcher#replaceAll(String)}
     * does, and returns the number of occurrences whose replacement differs from them. An occurrence that starts or
     * ends at a position of {@code protectedPositions}, when given, is left as it is. Fails as soon as the result is
     * longer than {@code maxLength}.
     */
    private static int replaceText(String text, String term, String replacement, Mode mode, Deadline deadline, long maxLength,
                                   BitSet protectedPositions, StringBuilder result) {
        if (text.isEmpty()) {
            return 0;
        }
        Matcher matcher;
        String matcherReplacement;
        switch (mode == null ? Mode.CASE_INSENSITIVE : mode) {
            case REGEX:
                matcher = Pattern.compile(term).matcher(new DeadlineCharSequence(text, deadline));
                matcherReplacement = replacement;
                break;
            case EXACT_MATCH:
                matcher = Pattern.compile(Pattern.quote(term)).matcher(text);
                matcherReplacement = Matcher.quoteReplacement(replacement);
                break;
            case CASE_INSENSITIVE:
            default:
                matcher = Pattern.compile(Pattern.quote(term), Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE).matcher(text);
                matcherReplacement = Matcher.quoteReplacement(replacement);
        }
        int matches = 0;
        int occurrences = 0;
        int copied = 0;
        while (matcher.find()) {
            if (protectedPositions != null && (protectedPositions.get(matcher.start()) || protectedPositions.get(matcher.end()))) {
                continue;
            }
            int replacementStart = result.length() + matcher.start() - copied;
            matcher.appendReplacement(result, matcherReplacement);
            checkLength(result, maxLength);
            copied = matcher.end();
            matches++;
            if (!result.substring(replacementStart).equals(matcher.group())) {
                occurrences++;
            }
        }
        if (matches == 0) {
            result.append(text);
        } else {
            matcher.appendTail(result);
        }
        return occurrences;
    }

    /**
     * A character sequence that fails once the deadline has passed: the regex engine reads its input
     * through {@link #charAt(int)}, so backtracking cannot outlive the deadline.
     */
    private static final class DeadlineCharSequence implements CharSequence {
        private final CharSequence inner;
        private final Deadline deadline;

        DeadlineCharSequence(CharSequence inner, Deadline deadline) {
            this.inner = inner;
            this.deadline = deadline;
        }

        @Override
        public char charAt(int index) {
            deadline.check();
            return inner.charAt(index);
        }

        @Override
        public int length() {
            return inner.length();
        }

        @Override
        public CharSequence subSequence(int start, int end) {
            return new DeadlineCharSequence(inner.subSequence(start, end), deadline);
        }

        @Override
        public String toString() {
            return inner.toString();
        }
    }

    private static String escapeText(String text) {
        return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }
}
