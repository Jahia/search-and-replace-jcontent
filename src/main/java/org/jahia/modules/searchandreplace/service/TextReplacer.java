package org.jahia.modules.searchandreplace.service;

import org.apache.commons.lang.StringEscapeUtils;

import java.util.ArrayList;
import java.util.BitSet;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Replaces a term in a text value. Plain text is replaced as a whole; rich text is split into markup
 * and text, and only the text between tags is replaced, so attributes (links, image sources, classes),
 * comments and the content of {@code script} and {@code style} elements are never changed. A {@code >}
 * inside a quoted attribute value belongs to its tag. In rich text, a match never starts or ends inside a
 * character reference such as {@code &#39;}.
 * When asked to keep the case, each occurrence gets the replacement in its own case ({@link ReplacementCase}). With whole words
 * ({@link Words}), an occurrence inside a longer word is left as it is; in rich text, a character reference that stands
 * for a letter, such as {@code &eacute;}, belongs to the word.
 * A regular expression runs for at most {@link #REGEX_TIMEOUT_MILLIS} on one value, and for at most
 * {@link #REGEX_CALL_TIMEOUT_MILLIS} over all the values that share a {@link RegexBudget}, so a pattern with
 * catastrophic backtracking fails with {@link RegexTimeoutException} instead of holding the thread.
 * A replacement may at most double a value, or add {@link #MAX_ADDED_CHARACTERS} characters to a
 * shorter one; past that it fails with {@link ValueTooLongException}. {@link #count} counts the occurrences that a
 * replacement changes, and fails the same way, without building the new value.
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

        private final long maxLength;

        ValueTooLongException(long maxLength) {
            super("The replacement would make a value longer than " + maxLength + " characters");
            this.maxLength = maxLength;
        }

        /** @return the most characters the value may hold */
        public long getMaxLength() {
            return maxLength;
        }
    }

    private static final String COMMENT_START = "<!--";
    private static final String COMMENT_END = "-->";
    private static final Pattern CHARACTER_REFERENCE = Pattern.compile("&(?:#[0-9]+|#[xX][0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);");
    private static final Pattern RAW_TEXT_OPENING = Pattern.compile("^<(script|style)\\b", Pattern.CASE_INSENSITIVE);

    /**
     * A value after the replacement, and how many occurrences of the term the replacement changed in it.
     */
    /**
     * A part of a value, from {@link #getStart()} included to {@link #getEnd()} excluded, counted in {@code char}s as
     * {@link String} indexes are.
     */
    public static final class Range {
        private final int start;
        private final int end;

        Range(int start, int end) {
            this.start = start;
            this.end = end;
        }

        public int getStart() {
            return start;
        }

        public int getEnd() {
            return end;
        }

        /** @return the same part, {@code offset} chars further */
        public Range shifted(int offset) {
            return new Range(start + offset, end + offset);
        }

        @Override
        public boolean equals(Object other) {
            return other instanceof Range && ((Range) other).start == start && ((Range) other).end == end;
        }

        @Override
        public int hashCode() {
            return 31 * start + end;
        }

        @Override
        public String toString() {
            return "[" + start + ", " + end + ")";
        }
    }

    public static final class Result {
        private final String value;
        private final int occurrences;
        private final List<Range> written;

        Result(String value, int occurrences) {
            this(value, occurrences, Collections.emptyList());
        }

        Result(String value, int occurrences, List<Range> written) {
            this.value = value;
            this.occurrences = occurrences;
            this.written = written;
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

        /**
         * @return the parts of the new value that the replacement writes, one for each occurrence that it changes, in
         * order; empty when the value was not built
         */
        public List<Range> getWritten() {
            return written;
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
        return apply(value, term, replacement, mode, false, false, kind, budget);
    }

    /**
     * Replaces every occurrence of the term in the value, as a whole word when {@code wholeWord} is true
     * ({@link Words}), in the case of each occurrence when {@code keepCase} is true ({@link ReplacementCase}), and counts
     * the occurrences it changed.
     *
     * @param wholeWord whether an occurrence inside a longer word is left as it is
     * @param keepCase  whether each occurrence gets the replacement in its own case, instead of as typed
     * @see #apply(String, String, String, Mode, TextFields.Kind, RegexBudget)
     */
    public static Result apply(String value, String term, String replacement, Mode mode, boolean wholeWord, boolean keepCase,
                               TextFields.Kind kind, RegexBudget budget) {
        return run(value, term, replacement, mode, wholeWord, keepCase, kind, budget, true);
    }

    /**
     * Counts the occurrences that {@link #apply(String, String, String, Mode, TextFields.Kind, RegexBudget)} changes in
     * the value, without building the new value. It fails as that method does, with {@link ValueTooLongException} and
     * {@link RegexTimeoutException}.
     *
     * @return the number of occurrences the replacement changes, 0 when nothing changes
     */
    public static int count(String value, String term, String replacement, Mode mode, TextFields.Kind kind, RegexBudget budget) {
        return count(value, term, replacement, mode, false, false, kind, budget);
    }

    /**
     * Counts the occurrences that {@link #apply(String, String, String, Mode, boolean, boolean, TextFields.Kind, RegexBudget)}
     * changes in the value, without building the new value.
     *
     * @return the number of occurrences the replacement changes, 0 when nothing changes
     */
    public static int count(String value, String term, String replacement, Mode mode, boolean wholeWord, boolean keepCase,
                            TextFields.Kind kind, RegexBudget budget) {
        return run(value, term, replacement, mode, wholeWord, keepCase, kind, budget, false).getOccurrences();
    }

    private static Result run(String value, String term, String replacement, Mode mode, boolean wholeWord, boolean keepCase,
                              TextFields.Kind kind, RegexBudget budget, boolean build) {
        if (value == null || term == null || term.isEmpty()) {
            return new Result(value, 0);
        }
        long start = System.nanoTime();
        try {
            Output output = new Output(maxLength(value), build ? new StringBuilder(value.length()) : null);
            Rule rule = new Rule(term, replacement == null ? "" : replacement, mode, wholeWord, keepCase, kind == TextFields.Kind.HTML);
            return replaceValue(value, rule, budget.deadlineFrom(start), output);
        } finally {
            budget.spend(System.nanoTime() - start);
        }
    }

    /**
     * How the occurrences of a term are found and replaced in one value. When asked to keep the case, with
     * {@link Mode#CASE_INSENSITIVE}, each occurrence gets the replacement in its own case ({@link ReplacementCase}), unless
     * the replacement differs from the term only by its case: the editor then changes the case, and every occurrence gets
     * the replacement as typed.
     */
    private static final class Rule {
        private final Pattern pattern;
        private final Mode mode;
        private final boolean wholeWord;
        private final boolean html;
        private final String replacement;
        private final boolean keepCase;

        private Rule(String term, String replacement, Mode mode, boolean wholeWord, boolean keepCase, boolean html) {
            this.mode = mode == null ? Mode.CASE_INSENSITIVE : mode;
            this.wholeWord = wholeWord;
            this.html = html;
            this.replacement = replacement;
            this.keepCase = keepCase && this.mode == Mode.CASE_INSENSITIVE && !replacement.equalsIgnoreCase(term);
            if (this.mode == Mode.REGEX) {
                pattern = Pattern.compile(term);
                return;
            }
            // In HTML text, '&', '<' and '>' are written as entities: match them the same way.
            String matched = html ? escapeText(term) : term;
            String literal = wholeWord ? Words.wholeWordPattern(matched, Pattern.quote(matched)) : Pattern.quote(matched);
            pattern = this.mode == Mode.EXACT_MATCH ? Pattern.compile(literal)
                    : Pattern.compile(literal, Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
        }

        private Matcher matcher(String text, Deadline deadline) {
            return pattern.matcher(mode == Mode.REGEX ? new DeadlineCharSequence(text, deadline) : text);
        }

        /** The text that replaces the occurrence, or {@code null} when the matcher expands the replacement (regular expression). */
        private String literalFor(String occurrence) {
            if (mode == Mode.REGEX) {
                return null;
            }
            String typed = keepCase
                    ? ReplacementCase.inCaseOf(html ? CHARACTER_REFERENCE.matcher(occurrence).replaceAll("") : occurrence, replacement)
                    : replacement;
            // In HTML text, the replacement is inserted as text
            return html ? escapeText(typed) : typed;
        }
    }

    private static Result replaceValue(String value, Rule rule, Deadline deadline, Output output) {
        if (!rule.html) {
            int occurrences = replaceText(value, rule, deadline, null, output);
            return new Result(output.finish(), occurrences, output.written());
        }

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
            occurrences += replaceOutsideRawText(value.substring(cursor, start), rawTextElement, rule, deadline, output);
            String tag = value.substring(start, end);
            output.copy(tag, 0);
            rawTextElement = nextRawTextElement(rawTextElement, tag);
            cursor = end;
        }
        occurrences += replaceOutsideRawText(value.substring(cursor), rawTextElement, rule, deadline, output);
        return new Result(output.finish(), occurrences, output.written());
    }

    /**
     * The end of the comment or tag that opens at {@code start}, past its {@code >}; the end of the value when a comment
     * or an attribute value of the tag has no end, as a browser reads it; -1 when nothing closes the tag, so the
     * {@code <} is text.
     */
    private static int markupEnd(String html, int start) {
        if (html.startsWith(COMMENT_START, start)) {
            int end = html.indexOf(COMMENT_END, start + COMMENT_START.length());
            return end < 0 ? html.length() : end + COMMENT_END.length();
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

    /**
     * Where a replacement goes: the new value, or only its length when the caller counts the occurrences. Either way, it
     * fails as soon as the new value is longer than its maximum.
     */
    private static final class Output {
        private final long maxLength;
        private final StringBuilder value;
        private final List<Range> written = new ArrayList<>();
        private StringBuilder fragment;
        private long length;

        private Output(long maxLength, StringBuilder value) {
            this.maxLength = maxLength;
            this.value = value;
        }

        private void copy(String text, int from) {
            if (value != null) {
                value.append(text, from, text.length());
            }
            length += text.length() - from;
        }

        /**
         * Appends the text from {@code copied} to the match, then the replacement of the match, and returns that
         * replacement: {@code literalReplacement} when given, else the replacement as the matcher expands it.
         */
        private String replace(Matcher matcher, int copied, String matcherReplacement, String literalReplacement) {
            int gap = matcher.start() - copied;
            String replaced;
            if (value != null) {
                int start = value.length() + gap;
                matcher.appendReplacement(value, matcherReplacement);
                replaced = value.substring(start);
            } else if (literalReplacement != null) {
                replaced = literalReplacement;
            } else {
                // Only the matcher expands group references, and it copies the text before the match with them
                if (fragment == null) {
                    fragment = new StringBuilder();
                }
                fragment.setLength(0);
                matcher.appendReplacement(fragment, matcherReplacement);
                replaced = fragment.substring(gap);
            }
            length += gap + replaced.length();
            requireMaxLength();
            return replaced;
        }

        /** Records the replacement that the value ends with, {@code length} chars long, as written: when building only */
        private void markWritten(int length) {
            if (value != null) {
                written.add(new Range(value.length() - length, value.length()));
            }
        }

        private List<Range> written() {
            return Collections.unmodifiableList(written);
        }

        /** @return the new value, {@code null} when counting */
        private String finish() {
            requireMaxLength();
            return value == null ? null : value.toString();
        }

        private void requireMaxLength() {
            if (length > maxLength) {
                throw new ValueTooLongException(maxLength);
            }
        }
    }

    // The content of a script or style element is copied as it is
    private static int replaceOutsideRawText(String text, String rawTextElement, Rule rule, Deadline deadline, Output output) {
        if (rawTextElement != null) {
            output.copy(text, 0);
            return 0;
        }
        return replaceText(text, rule, deadline, insideCharacterReferences(text), output);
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
     * Appends the text, with each occurrence of the term replaced, to the output, as {@link Matcher#replaceAll(String)}
     * does, and returns the number of occurrences whose replacement differs from them. An occurrence that starts or
     * ends at a position of {@code protectedPositions}, when given, is left as it is, and so is one inside a longer word
     * when the rule asks for whole words. {@code protectedPositions} is given for HTML text only.
     */
    private static int replaceText(String text, Rule rule, Deadline deadline, BitSet protectedPositions, Output output) {
        if (text.isEmpty()) {
            return 0;
        }
        Matcher matcher = rule.matcher(text, deadline);
        int occurrences = 0;
        int copied = 0;
        while (matcher.find()) {
            int start = matcher.start();
            int end = matcher.end();
            if (protectedPositions != null && (protectedPositions.get(start) || protectedPositions.get(end))) {
                continue;
            }
            if (rule.wholeWord && (!Words.isWholeWordAt(text, start, end)
                    || (protectedPositions != null && touchesWordReference(text, start, end)))) {
                continue;
            }
            String occurrence = matcher.group();
            String literal = rule.literalFor(occurrence);
            String replaced = output.replace(matcher, copied, literal == null ? rule.replacement : Matcher.quoteReplacement(literal), literal);
            copied = end;
            if (!replaced.equals(occurrence)) {
                occurrences++;
                output.markWritten(replaced.length());
            }
        }
        output.copy(text, copied);
        return occurrences;
    }

    /**
     * Whether a character reference that stands for a word character, such as {@code &eacute;}, touches the occurrence
     * at {@code [start, end)} of HTML text, on a side where the occurrence starts or ends with a word character.
     */
    private static boolean touchesWordReference(String text, int start, int end) {
        if (start > 0 && text.charAt(start - 1) == ';' && Words.isWordCharacter(text.codePointAt(start))) {
            int ampersand = referenceStart(text, start - 1);
            if (ampersand >= 0 && isWordReference(text.substring(ampersand, start))) {
                return true;
            }
        }
        if (end < text.length() && text.charAt(end) == '&' && Words.isWordCharacter(text.codePointBefore(end))) {
            Matcher reference = CHARACTER_REFERENCE.matcher(text).region(end, text.length());
            return reference.lookingAt() && isWordReference(reference.group());
        }
        return false;
    }

    /**
     * The {@code &} of the character reference, such as {@code &eacute;} or {@code &#233;}, that ends with the semicolon
     * at {@code semicolon}; -1 when a character that no reference holds comes before it.
     */
    private static int referenceStart(String text, int semicolon) {
        for (int i = semicolon - 1; i >= 0; i--) {
            char c = text.charAt(i);
            if (c == '&') {
                return i;
            }
            if (c != '#' && (c >= 128 || !Character.isLetterOrDigit(c))) {
                return -1;
            }
        }
        return -1;
    }

    /** Whether the text is one character reference that stands for a word character. */
    private static boolean isWordReference(String text) {
        if (!CHARACTER_REFERENCE.matcher(text).matches()) {
            return false;
        }
        String decoded = StringEscapeUtils.unescapeHtml(text);
        return !decoded.equals(text) && decoded.codePointCount(0, decoded.length()) == 1 && Words.isWordCharacter(decoded.codePointAt(0));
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
