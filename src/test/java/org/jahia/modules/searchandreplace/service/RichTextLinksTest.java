package org.jahia.modules.searchandreplace.service;

import org.junit.Test;

import static org.junit.Assert.assertEquals;

public class RichTextLinksTest {

    @Test
    public void countsTheLinksAndImagesJahiaReadsAsMissing() {
        assertEquals(2, RichTextLinks.countMissing("<a href=\"#\">a</a><img src='/missing-image.png'>"));
        assertEquals(1, RichTextLinks.countMissing("<a href = \"#\">a</a>"));
    }

    @Test
    public void countsNoOtherValue() {
        assertEquals(0, RichTextLinks.countMissing(null));
        assertEquals(0, RichTextLinks.countMissing("<a href=\"#top\">a</a><img src=\"/files/{workspace}/missing-image.png\">"));
        assertEquals(0, RichTextLinks.countMissing("<a href=\"#'>a</a>"));
        assertEquals(0, RichTextLinks.countMissing("<a href=\"##cms-context##/{mode}/{lang}/##ref:link1##.html\">a</a>"));
    }
}
