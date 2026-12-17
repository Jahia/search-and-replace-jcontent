package org.jahia.modules.searchandreplace.service;

import java.util.Locale;

/**
 * Writes a replacement in the case of the hit it replaces, when the editor keeps the original case. A hit in capitals
 * gives a replacement in capitals, a hit in lower case a replacement in lower case, and a hit with a capital first
 * letter a replacement with a capital first letter, the rest as typed; any other hit, such as "McPhone", gives the
 * replacement as typed. Replacing "dwarves" with "Wood elves" writes "WOOD ELVES" for "DWARVES", "wood elves" for
 * "dwarves" and "Wood elves" for "Dwarves". Stateless and thread-safe.
 */
public final class ReplacementCase {

    private ReplacementCase() {
    }

    /**
     * The replacement in the case of the hit.
     *
     * @param hit         the text replaced, as an editor reads it: no markup and no character reference
     * @param replacement the replacement as typed
     * @return the replacement in capitals, in lower case, with a capital first letter, or as typed
     */
    public static String inCaseOf(String hit, String replacement) {
        int letters = 0;
        boolean allUpper = true;
        boolean allLower = true;
        boolean firstUpper = false;
        boolean restLower = true;
        for (int i = 0; i < hit.length(); i += Character.charCount(hit.codePointAt(i))) {
            int codePoint = hit.codePointAt(i);
            if (!Character.isLetter(codePoint)) {
                continue;
            }
            boolean upper = Character.isUpperCase(codePoint) || Character.isTitleCase(codePoint);
            allUpper &= upper;
            allLower &= Character.isLowerCase(codePoint);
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
        if (letters >= 1 && allLower) {
            return replacement.toLowerCase(Locale.ROOT);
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
