package org.jahia.modules.searchandreplace.service;

import org.jahia.services.content.JCRNodeIteratorWrapper;
import org.jahia.services.content.JCRNodeWrapper;
import org.jahia.services.content.JCRPropertyWrapper;

import javax.jcr.Property;
import javax.jcr.RepositoryException;
import javax.jcr.Value;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Reads the links of a rich text to items and media files as Jahia stores them: a placeholder in the value, such
 * as {@code ##ref:link1##}, and a {@code j:referenceInField} child of the item that names the target. Read through
 * the API, a placeholder becomes the path of its target, or {@code #} ({@code /missing-image.png} for an image)
 * when the target no longer exists. A save parses the links of the new value again: it would drop such a link
 * and its child, and a changed path would point the link to another item. Stateless and thread-safe.
 */
public final class RichTextLinks {

    private static final String REFERENCES_IN_FIELD = "jmix:referencesInField";
    private static final String REFERENCE_IN_FIELD_CHILDREN = "j:referenceInField*";
    private static final String FIELD_NAME = "j:fieldName";
    private static final String REFERENCE = "j:reference";
    private static final Pattern PLACEHOLDER = Pattern.compile("##ref:link(\\d+)##");
    // The attribute values Jahia reads for a link and an image whose target no longer exists
    private static final Pattern MISSING_TARGET = Pattern.compile("=\\s*([\"'])(?:#|/missing-image\\.png)\\1");

    private RichTextLinks() {
    }

    /**
     * Tells whether a link or an image of the property reads as missing, because its target no longer exists: a
     * save of the value as read would remove the link.
     *
     * @param node         the item, read in the language of the replacement
     * @param propertyName the property
     * @return {@code true} when a value read holds more missing links than the value stored
     * @throws RepositoryException when the property cannot be read
     */
    public static boolean hasMissingTarget(JCRNodeWrapper node, String propertyName) throws RepositoryException {
        if (!node.isNodeType(REFERENCES_IN_FIELD) || !node.hasProperty(propertyName)) {
            return false;
        }
        JCRPropertyWrapper property = node.getProperty(propertyName);
        String[] read = strings(property);
        String[] stored = strings(property.getRealProperty());
        for (int i = 0; i < read.length; i++) {
            if (countMissing(read[i]) > countMissing(i < stored.length ? stored[i] : null)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Lists the links of the property as the stored value names them, in their order: the target of each placeholder,
     * as its {@code j:referenceInField} child names it. A save that keeps every link of the property keeps this list.
     *
     * @param node         the item, read in the language of the replacement
     * @param propertyName the property
     * @return one target identifier per placeholder of the stored values, an empty string when no child names it;
     *         empty when the property holds no link
     * @throws RepositoryException when the property or the children cannot be read
     */
    public static List<String> links(JCRNodeWrapper node, String propertyName) throws RepositoryException {
        List<String> links = new ArrayList<>();
        if (!node.isNodeType(REFERENCES_IN_FIELD) || !node.hasProperty(propertyName)) {
            return links;
        }
        JCRPropertyWrapper property = node.getProperty(propertyName);
        Map<String, String> targets = targets(node, fieldName(node, property));
        for (String stored : strings(property.getRealProperty())) {
            Matcher placeholder = PLACEHOLDER.matcher(stored == null ? "" : stored);
            while (placeholder.find()) {
                links.add(targets.getOrDefault(placeholder.group(1), ""));
            }
        }
        return links;
    }

    /** The target of each link of the field, by the number its placeholder and its child end with. */
    private static Map<String, String> targets(JCRNodeWrapper node, String fieldName) throws RepositoryException {
        Map<String, String> targets = new HashMap<>();
        JCRNodeIteratorWrapper children = node.getNodes(REFERENCE_IN_FIELD_CHILDREN);
        while (children.hasNext()) {
            JCRNodeWrapper child = (JCRNodeWrapper) children.nextNode();
            if (child.hasProperty(FIELD_NAME) && fieldName.equals(child.getProperty(FIELD_NAME).getString())
                    && child.hasProperty(REFERENCE)) {
                String name = child.getName();
                targets.put(name.substring(name.lastIndexOf('_') + 1), child.getProperty(REFERENCE).getString());
            }
        }
        return targets;
    }

    /** The field name the children of the links of the property hold: its name, and its language when translated. */
    private static String fieldName(JCRNodeWrapper node, JCRPropertyWrapper property) throws RepositoryException {
        String name = property.getName();
        return node.getApplicablePropertyDefinition(name).isInternationalized() ? name + "_" + property.getLocale() : name;
    }

    private static String[] strings(Property property) throws RepositoryException {
        Value[] values = property.isMultiple() ? property.getValues() : new Value[]{property.getValue()};
        String[] strings = new String[values.length];
        for (int i = 0; i < values.length; i++) {
            strings[i] = values[i] == null ? null : values[i].getString();
        }
        return strings;
    }

    static int countMissing(String value) {
        if (value == null) {
            return 0;
        }
        int count = 0;
        Matcher matcher = MISSING_TARGET.matcher(value);
        while (matcher.find()) {
            count++;
        }
        return count;
    }
}
