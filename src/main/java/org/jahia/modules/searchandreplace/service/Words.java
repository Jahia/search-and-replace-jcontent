package org.jahia.modules.searchandreplace.service;

/**
 * What a whole word is, for the Whole word option of the search and the replacement. A word character is a letter, a
 * combining mark, a digit or an underscore; anything else, such as a space, a hyphen or an apostrophe, separates words.
 * A hit is a whole word when no word character touches it on a side where it starts or ends with one: "Durin" is a
 * whole word in "Durin's", "dwarve" is not one in "Dwarves". Stateless and thread-safe.
 */
public final class Words {

    private static final String WORD_CHARACTER = "[\\p{L}\\p{M}\\p{N}_]";

    private Words() {
    }

    /** Whether the code point is a letter, a combining mark, a digit or an underscore. */
    public static boolean isWordCharacter(int codePoint) {
        if (codePoint == '_') {
            return true;
        }
        switch (Character.getType(codePoint)) {
            case Character.UPPERCASE_LETTER:
            case Character.LOWERCASE_LETTER:
            case Character.TITLECASE_LETTER:
            case Character.MODIFIER_LETTER:
            case Character.OTHER_LETTER:
            case Character.NON_SPACING_MARK:
            case Character.ENCLOSING_MARK:
            case Character.COMBINING_SPACING_MARK:
            case Character.DECIMAL_DIGIT_NUMBER:
            case Character.LETTER_NUMBER:
            case Character.OTHER_NUMBER:
                return true;
            default:
                return false;
        }
    }

    /** Whether the hit at {@code [start, end)} of the text is a whole word there. */
    public static boolean isWholeWordAt(CharSequence text, int start, int end) {
        if (end <= start) {
            return true;
        }
        if (start > 0 && isWordCharacter(Character.codePointAt(text, start)) && isWordCharacter(Character.codePointBefore(text, start))) {
            return false;
        }
        return end >= text.length() || !isWordCharacter(Character.codePointBefore(text, end))
                || !isWordCharacter(Character.codePointAt(text, end));
    }

    /** Whether the text holds the term, as a whole word when {@code wholeWord} is true. */
    public static boolean contains(String text, String term, boolean wholeWord) {
        if (!wholeWord || term.isEmpty()) {
            return text.contains(term);
        }
        for (int i = text.indexOf(term); i >= 0; i = text.indexOf(term, i + 1)) {
            if (isWholeWordAt(text, i, i + term.length())) {
                return true;
            }
        }
        return false;
    }

    /**
     * The regular expression of a literal term, {@code quotedTerm}, that also requires no word character next to it on
     * each side where the term starts or ends with one.
     */
    static String wholeWordPattern(String term, String quotedTerm) {
        if (term.isEmpty()) {
            return quotedTerm;
        }
        String before = isWordCharacter(term.codePointAt(0)) ? "(?<!" + WORD_CHARACTER + ")" : "";
        String after = isWordCharacter(term.codePointBefore(term.length())) ? "(?!" + WORD_CHARACTER + ")" : "";
        return before + quotedTerm + after;
    }
}
