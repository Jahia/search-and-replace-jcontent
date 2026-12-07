package org.jahia.modules.searchandreplace.service;

import org.apache.jackrabbit.value.StringValue;
import org.jahia.services.content.nodetypes.ExtendedPropertyDefinition;
import org.jahia.services.content.nodetypes.Name;
import org.jahia.services.content.nodetypes.SelectorType;
import org.junit.Test;

import javax.jcr.PropertyType;
import javax.jcr.Value;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

public class TextFieldsTest {

    /** A definition as a CND declares it: a name, a type and a selector, nothing else. */
    private static ExtendedPropertyDefinition definition(String name, int requiredType, int selector) {
        ExtendedPropertyDefinition definition = new ExtendedPropertyDefinition(null);
        int colon = name.indexOf(':');
        definition.setName(colon < 0 ? new Name(name, "", "")
                : new Name(name.substring(colon + 1), name.substring(0, colon), "http://example.com/" + name.substring(0, colon)));
        definition.setRequiredType(requiredType);
        definition.setSelector(selector);
        return definition;
    }

    private static ExtendedPropertyDefinition smallText(String name) {
        return definition(name, PropertyType.STRING, SelectorType.SMALLTEXT);
    }

    @Test
    public void systemNamesAreRefusedExceptTitleAndDescription() {
        assertTrue(TextFields.isEditableName("jcr:title"));
        assertTrue(TextFields.isEditableName("jcr:description"));
        assertTrue(TextFields.isEditableName("text"));
        assertTrue(TextFields.isEditableName("seo:keywords"));
        assertFalse(TextFields.isEditableName("j:url"));
        assertFalse(TextFields.isEditableName("j:tagList"));
        assertFalse(TextFields.isEditableName("wem:jsonFilter"));
        assertFalse(TextFields.isEditableName("jcr:uuid"));
        assertFalse(TextFields.isEditableName(""));
        assertFalse(TextFields.isEditableName(null));
    }

    @Test
    public void missingNodeOrDefinitionIsNotText() {
        assertNull(TextFields.kindOf(null, "text"));
        assertNull(TextFields.kindOf((ExtendedPropertyDefinition) null));
    }

    @Test
    public void aStringEditedAsSmallTextTextAreaOrRichTextIsText() {
        assertEquals(TextFields.Kind.PLAIN, TextFields.kindOf(smallText("title")));
        assertEquals(TextFields.Kind.PLAIN, TextFields.kindOf(definition("summary", PropertyType.STRING, SelectorType.TEXTAREA)));
        assertEquals(TextFields.Kind.HTML, TextFields.kindOf(definition("body", PropertyType.STRING, SelectorType.RICHTEXT)));
        assertEquals(TextFields.Kind.PLAIN, TextFields.kindOf(smallText("jcr:title")));
        assertEquals(TextFields.Kind.PLAIN, TextFields.kindOf(smallText("jcr:description")));
    }

    @Test
    public void aMultipleTextFieldIsText() {
        ExtendedPropertyDefinition keywords = smallText("keywords");
        keywords.setMultiple(true);
        assertEquals(TextFields.Kind.PLAIN, TextFields.kindOf(keywords));
    }

    @Test
    public void everyTypeOtherThanStringIsNotText() {
        int[] types = {PropertyType.LONG, PropertyType.DOUBLE, PropertyType.DECIMAL, PropertyType.DATE, PropertyType.BOOLEAN,
                PropertyType.REFERENCE, PropertyType.WEAKREFERENCE, PropertyType.NAME, PropertyType.PATH, PropertyType.URI,
                PropertyType.BINARY, PropertyType.UNDEFINED};
        for (int type : types) {
            assertNull(PropertyType.nameFromValue(type) + " edited as small text",
                    TextFields.kindOf(definition("value", type, SelectorType.SMALLTEXT)));
        }
    }

    @Test
    public void aStringWithAnotherSelectorIsNotText() {
        int[] selectors = {SelectorType.CHOICELIST, SelectorType.CONTENTPICKER, SelectorType.CATEGORY, SelectorType.TAG,
                SelectorType.COLOR, SelectorType.DATEPICKER, SelectorType.DATETIMEPICKER, SelectorType.CHECKBOX, SelectorType.CRON,
                SelectorType.FILEUPLOAD, SelectorType.PAGE};
        for (int selector : selectors) {
            assertNull("string with selector " + selector, TextFields.kindOf(definition("value", PropertyType.STRING, selector)));
        }
    }

    @Test
    public void aStringWithValueConstraintsIsNotText() {
        ExtendedPropertyDefinition constrained = smallText("code");
        constrained.setValueConstraints(new Value[]{new StringValue("acme-.*")});
        assertNull(TextFields.kindOf(constrained));
    }

    @Test
    public void aHiddenOrProtectedStringIsNotText() {
        ExtendedPropertyDefinition hidden = smallText("hiddenText");
        hidden.setHidden(true);
        assertNull(TextFields.kindOf(hidden));
        ExtendedPropertyDefinition protectedText = smallText("protectedText");
        protectedText.setProtected(true);
        assertNull(TextFields.kindOf(protectedText));
    }

    @Test
    public void aResidualOrSystemStringIsNotText() {
        assertNull(TextFields.kindOf(smallText("*")));
        assertNull(TextFields.kindOf(smallText("j:url")));
        assertNull(TextFields.kindOf(smallText("j:nodename")));
        assertNull(TextFields.kindOf(smallText("j:fullpath")));
        assertNull(TextFields.kindOf(smallText("wem:jsonFilter")));
    }
}
