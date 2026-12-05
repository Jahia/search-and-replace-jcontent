package org.jahia.modules.searchandreplace.service;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Replaces a term in a text value. Plain text is replaced as a whole; rich text is split into markup
 * and text, and only the text between tags is replaced, so attributes (links, image sources, classes),
 * comments and the content of {@code script} and {@code style} elements are never changed.
 * A regular expression runs for at most {@link #REGEX_TIMEOUT_MILLIS} per value, so a pattern with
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

    /**
     * Thrown when a regular expression runs longer than {@link #REGEX_TIMEOUT_MILLIS} on one value.
     */
    public static final class RegexTimeoutException extends RuntimeException {
        private static final long serialVersionUID = 1L;

        RegexTimeoutException() {
            super("The regular expression took longer than " + REGEX_TIMEOUT_MILLIS + " ms on one value");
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

    private static final Pattern MARKUP = Pattern.compile("<!--.*?-->|<[^>]*>", Pattern.DOTALL);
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

    static String replace(String value, String term, String replacement, Mode mode, TextFields.Kind kind, long regexTimeoutMillis) {
        return apply(value, term, replacement, mode, kind, regexTimeoutMillis).getValue();
    }

    /**
     * Replaces every occurrence of the term in the value, and counts the occurrences it changed.
     *
     * @param value       the current value, may be {@code null}
     * @param term        the term to find; an empty term changes nothing
     * @param replacement the replacement, {@code null} is an empty string
     * @param mode        how the term is matched
     * @param kind        whether the value is plain text or rich text
     * @return the new value and the number of occurrences changed, 0 when nothing changed
     */
    public static Result apply(String value, String term, String replacement, Mode mode, TextFields.Kind kind) {
        return apply(value, term, replacement, mode, kind, REGEX_TIMEOUT_MILLIS);
    }

    static Result apply(String value, String term, String replacement, Mode mode, TextFields.Kind kind, long regexTimeoutMillis) {
        long deadline = System.nanoTime() + regexTimeoutMillis * 1_000_000L;
        if (value == null || term == null || term.isEmpty()) {
            return new Result(value, 0);
        }
        String safeReplacement = replacement == null ? "" : replacement;
        long maxLength = maxLength(value);
        StringBuilder result = new StringBuilder(value.length());
        if (kind != TextFields.Kind.HTML) {
            int occurrences = replaceText(value, term, safeReplacement, mode, deadline, maxLength, result);
            return new Result(checkLength(result, maxLength).toString(), occurrences);
        }

        // In HTML text, '&', '<' and '>' are written as entities: match and insert them the same way.
        String htmlTerm = mode == Mode.REGEX ? term : escapeText(term);
        String htmlReplacement = mode == Mode.REGEX ? safeReplacement : escapeText(safeReplacement);

        int occurrences = 0;
        Matcher markup = MARKUP.matcher(value);
        int cursor = 0;
        String rawTextElement = null;
        while (markup.find()) {
            occurrences += replaceOutsideRawText(value.substring(cursor, markup.start()), rawTextElement, htmlTerm, htmlReplacement, mode, deadline,
                    maxLength, result);
            String tag = markup.group();
            result.append(tag);
            rawTextElement = nextRawTextElement(rawTextElement, tag);
            cursor = markup.end();
        }
        occurrences += replaceOutsideRawText(value.substring(cursor), rawTextElement, htmlTerm, htmlReplacement, mode, deadline, maxLength, result);
        return new Result(checkLength(result, maxLength).toString(), occurrences);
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
    private static int replaceOutsideRawText(String text, String rawTextElement, String term, String replacement, Mode mode, long deadline,
                                             long maxLength, StringBuilder result) {
        if (rawTextElement != null) {
            result.append(text);
            return 0;
        }
        return replaceText(text, term, replacement, mode, deadline, maxLength, result);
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
     * does, and returns the number of occurrences whose replacement differs from them. Fails as soon as the result
     * is longer than {@code maxLength}.
     */
    private static int replaceText(String text, String term, String replacement, Mode mode, long deadline, long maxLength,
                                   StringBuilder result) {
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
        private final long deadline;

        DeadlineCharSequence(CharSequence inner, long deadline) {
            this.inner = inner;
            this.deadline = deadline;
        }

        @Override
        public char charAt(int index) {
            if (System.nanoTime() > deadline) {
                throw new RegexTimeoutException();
            }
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
