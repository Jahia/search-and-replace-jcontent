package org.jahia.modules.searchandreplace.service;

import org.junit.Test;

import static org.junit.Assert.assertEquals;

public class ReplacementCaseTest {

    @Test
    public void writesTheReplacementInCapitalsForAHitInCapitals() {
        assertEquals("DWARVE", ReplacementCase.inCaseOf("DWARF", "dwarve"));
        assertEquals("WOOD ELVES", ReplacementCase.inCaseOf("DWARVES", "Wood Elves"));
        assertEquals("HIGH-ELVES", ReplacementCase.inCaseOf("DWARVES", "high-elves"));
        assertEquals("ÉTÉ", ReplacementCase.inCaseOf("SUMMER", "été"));
    }

    @Test
    public void writesTheReplacementInLowerCaseForAHitInLowerCase() {
        assertEquals("dwarve", ReplacementCase.inCaseOf("dwarf", "dwarve"));
        assertEquals("elves", ReplacementCase.inCaseOf("dwarves", "Elves"));
        assertEquals("wood elves", ReplacementCase.inCaseOf("dwarves", "Wood ELVES"));
        assertEquals("jahia", ReplacementCase.inCaseOf("acme", "Jahia"));
        assertEquals("été", ReplacementCase.inCaseOf("summer", "ÉTÉ"));
        assertEquals("the", ReplacementCase.inCaseOf("a", "The"));
    }

    @Test
    public void writesACapitalFirstLetterForAHitWithACapitalFirstLetter() {
        assertEquals("Dwarve", ReplacementCase.inCaseOf("Dwarf", "dwarve"));
        assertEquals("Wood elves", ReplacementCase.inCaseOf("Dwarves", "wood elves"));
        // The rest of the replacement stays as typed
        assertEquals("Wood Elves", ReplacementCase.inCaseOf("Dwarves", "Wood Elves"));
        assertEquals("IPhone", ReplacementCase.inCaseOf("Dwarves", "iPhone"));
        // One capital letter is a capital first letter, not a hit in capitals
        assertEquals("The", ReplacementCase.inCaseOf("A", "the"));
        assertEquals("(Dwarve)", ReplacementCase.inCaseOf("Dwarf", "(dwarve)"));
        assertEquals("Été", ReplacementCase.inCaseOf("Summer", "été"));
    }

    @Test
    public void writesTheReplacementAsTypedForAnyOtherHit() {
        assertEquals("iPhone", ReplacementCase.inCaseOf("McPhone", "iPhone"));
        assertEquals("Elves", ReplacementCase.inCaseOf("dWARVES", "Elves"));
        assertEquals("wood Elves", ReplacementCase.inCaseOf("DwArVeS", "wood Elves"));
        assertEquals("v2", ReplacementCase.inCaseOf("42", "v2"));
        assertEquals("$5", ReplacementCase.inCaseOf("X", "$5"));
        assertEquals("", ReplacementCase.inCaseOf("Dwarf", ""));
    }
}
