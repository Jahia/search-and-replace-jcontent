package org.jahia.modules.searchandreplace.service;

import java.util.Locale;

/**
 * Writes a replacement in the case of the hit it replaces, for a replacement that ignores case. A hit in capitals
 * gives a replacement in capitals, and a hit with a capital first letter gives a replacement with a capital first
 * letter; any other hit, such as one in lower case, gives the replacement as typed. Replacing "dwarf" with "dwarve"
 * writes "DWARVE" for "DWARF", "Dwarve" for "Dwarf" and "dwarve" for "dwarf". Stateless and thread-safe.
 */
public final class ReplacementCase {

    private ReplacementCase() {
    }

    /**
     * The replacement in the case of the hit.
     *
     * @param hit         the text replaced, as an editor reads it: no markup and no character reference
     * @param replacement the replacement as typed
     * @return the replacement in capitals, with a capital first letter, or as typed
     */
    public static String inCaseOf(String hit, String replacement) {
        int letters = 0;
        boolean allUpper = true;
        boolean firstUpper = false;
        boolean restLower = true;
        for (int i = 0; i < hit.length(); i += Character.charCount(hit.codePointAt(i))) {
            int codePoint = hit.codePointAt(i);
            if (!Character.isLetter(codePoint)) {
                continue;
            }
            boolean upper = Character.isUpperCase(codePoint) || Character.isTitleCase(codePoint);
            allUpper &= upper;
            if (letters == 0) {
                firstUpper = upper;
            } else {
                restLower &= Character.isLowerCase(codePoint);
            }
            letters++;
        }
        if (letters >= 2 && allUpper) {
            return replacement.toUpperCase(Locale.ROOT);
        }
        if (letters >= 1 && firstUpper && restLower) {
            return withCapitalFirstLetter(replacement);
        }
        return replacement;
    }

    private static String withCapitalFirstLetter(String text) {
        for (int i = 0; i < text.length(); i += Character.charCount(text.codePointAt(i))) {
            int codePoint = text.codePointAt(i);
            if (Character.isLetter(codePoint)) {
                return text.substring(0, i) + new String(Character.toChars(Character.toTitleCase(codePoint)))
                        + text.substring(i + Character.charCount(codePoint));
            }
        }
        return text;
    }
}
