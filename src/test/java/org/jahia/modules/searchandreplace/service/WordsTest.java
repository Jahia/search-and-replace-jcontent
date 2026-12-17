package org.jahia.modules.searchandreplace.service;

import org.junit.Test;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class WordsTest {

    @Test
    public void aLetterADigitAMarkAndTheUnderscoreAreWordCharacters() {
        for (String character : new String[]{"a", "é", "Ж", "日", "7", "́", "_"}) {
            assertTrue(character, Words.isWordCharacter(character.codePointAt(0)));
        }
        for (String character : new String[]{" ", "-", "'", "’", ".", " ", "&", ";"}) {
            assertFalse(character, Words.isWordCharacter(character.codePointAt(0)));
        }
    }

    @Test
    public void findsAWholeWordOnlyWhenNoWordCharacterTouchesIt() {
        assertTrue(Words.contains("durin's day", "durin", true));
        assertTrue(Words.contains("the dwarves and a dwarve", "dwarve", true));
        assertFalse(Words.contains("the dwarves", "dwarve", true));
        assertFalse(Words.contains("mirkwood", "wood", true));
        assertTrue(Words.contains("mirkwood", "wood", false));
        assertTrue(Words.contains("elf-friend", "elf", true));
        // A term that starts or ends with a separator needs no boundary on that side
        assertTrue(Words.contains("a .net app", ".net", true));
        assertFalse(Words.contains("a .network", ".net", true));
        assertTrue(Words.isWholeWordAt("dwarf", 0, 5));
        assertFalse(Words.isWholeWordAt("dwarfs", 0, 5));
    }
}
