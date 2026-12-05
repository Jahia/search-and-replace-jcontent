package org.jahia.modules.searchandreplace.service;

import org.junit.Test;

import static org.junit.Assert.assertEquals;

public class ReplacementCaseTest {

    @Test
    public void keepsTheCaseOfTheHit() {
        assertEquals("DWARVE", ReplacementCase.inCaseOf("DWARF", "dwarve"));
        assertEquals("Dwarve", ReplacementCase.inCaseOf("Dwarf", "dwarve"));
        assertEquals("dwarve", ReplacementCase.inCaseOf("dwarf", "dwarve"));
        assertEquals("The", ReplacementCase.inCaseOf("A", "the"));
        assertEquals("(Dwarve)", ReplacementCase.inCaseOf("Dwarf", "(dwarve)"));
        assertEquals("ÉTÉ", ReplacementCase.inCaseOf("SUMMER", "été"));
    }

    @Test
    public void writesTheReplacementAsTypedForAnyOtherHit() {
        assertEquals("Jahia", ReplacementCase.inCaseOf("acme", "Jahia"));
        assertEquals("iPhone", ReplacementCase.inCaseOf("McPhone", "iPhone"));
        assertEquals("v2", ReplacementCase.inCaseOf("42", "v2"));
        assertEquals("$5", ReplacementCase.inCaseOf("X", "$5"));
        assertEquals("", ReplacementCase.inCaseOf("Dwarf", ""));
    }
}
