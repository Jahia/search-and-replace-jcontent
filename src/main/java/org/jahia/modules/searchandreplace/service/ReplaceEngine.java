package org.jahia.modules.searchandreplace.service;

import org.jahia.services.content.JCRNodeWrapper;
import org.jahia.services.content.JCRPropertyWrapper;

import javax.jcr.RepositoryException;
import javax.jcr.Value;
import javax.jcr.nodetype.ConstraintViolationException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Objects;

/**
 * Computes, and optionally writes, the replacement of a term in the named properties of one content
 * item, when they are text fields ({@link TextFields}), or only counts what it changes. Nothing else of the item,
 * and nothing below it, is read or changed.
 * <p>
 * The node must come from a session opened for the calling user and the target language: i18n
 * properties are then read and written in that language, and the repository enforces the user's
 * rights (read, write, per-language write). Nothing is saved here; the caller saves the session.
 * <p>
 * A change never touches the links of a rich text to items and media files ({@link RichTextLinks}): a value whose
 * link reads as missing is refused, and a write that would change the target of a link fails.
 * Stateless; a call must stay on the thread that owns the session. The {@link Request} of a call carries the
 * time its regular expression may still run, so a call builds one request for all its items.
 */
public final class ReplaceEngine {

    /**
     * What to replace, and the time its regular expression may still run over the items of the call
     * ({@link TextReplacer.RegexBudget}). One per call; not thread-safe.
     */
    public static final class Request {
        private final String term;
        private final String replacement;
        private final TextReplacer.Mode mode;
        private final boolean wholeWord;
        private final TextReplacer.RegexBudget regexBudget = new TextReplacer.RegexBudget();

        /**
         * @param term        the term to find, not empty
         * @param replacement the replacement, {@code null} is an empty string
         * @param mode        how the term is matched
         * @param wholeWord   whether an occurrence inside a longer word is left as it is
         */
        public Request(String term, String replacement, TextReplacer.Mode mode, boolean wholeWord) {
            this.term = term;
            this.replacement = replacement;
            this.mode = mode;
            this.wholeWord = wholeWord;
        }
    }

    /**
     * One property that the replacement changes.
     */
    public static final class Change {
        private final String propertyName;
        private final String oldValue;
        private final String newValue;
        private final int occurrences;

        Change(String propertyName, String oldValue, String newValue, int occurrences) {
            this.propertyName = propertyName;
            this.oldValue = oldValue;
            this.newValue = newValue;
            this.occurrences = occurrences;
        }

        /** @return the property name */
        public String getPropertyName() {
            return propertyName;
        }

        /** @return the current value (values of a multiple property joined with a line break) */
        public String getOldValue() {
            return oldValue;
        }

        /** @return the value after replacement (same format as {@link #getOldValue()}) */
        public String getNewValue() {
            return newValue;
        }

        /** @return the occurrences of the term the replacement replaces, in every value of a multiple property */
        public int getOccurrences() {
            return occurrences;
        }
    }

    /**
     * What the replacement changes in one content item.
     */
    public static final class Count {
        private final int properties;
        private final int occurrences;

        Count(int properties, int occurrences) {
            this.properties = properties;
            this.occurrences = occurrences;
        }

        /** @return the properties the replacement changes */
        public int getProperties() {
            return properties;
        }

        /** @return the occurrences of the term the replacement changes, in all these properties */
        public int getOccurrences() {
            return occurrences;
        }
    }

    private ReplaceEngine() {
    }

    /**
     * Lists, and when {@code write} is {@code true} applies, the change of each named property of the
     * node. A name that is not a text field of the node, or that the node does not hold, changes nothing.
     *
     * @param node          the content item, read with the calling user's session in the target language
     * @param propertyNames the properties to change
     * @param request       what to replace
     * @param write         {@code true} to set the new values on the session, {@code false} for a preview
     * @return the changes, in the order of the names; empty when nothing matches
     * @throws RepositoryException when a value cannot be read or written (missing right, lock), or when the change
     *                             would remove or change a link of a rich text; nothing is saved, and the caller
     *                             discards the changes of the session
     */
    public static List<Change> apply(JCRNodeWrapper node, Collection<String> propertyNames, Request request, boolean write)
            throws RepositoryException {
        List<Change> changes = new ArrayList<>();
        for (String name : propertyNames) {
            TextFields.Kind kind = TextFields.kindOf(node, name);
            if (kind != null && node.hasProperty(name)) {
                replaceProperty(node, node.getProperty(name), kind, request, write, changes);
            }
        }
        return changes;
    }

    /**
     * Counts what {@link #apply} changes in the named properties of the node, without building the new values: a
     * property counts when the replacement changes an occurrence in it. It fails where a preview fails: on a value it
     * cannot read, a value that would grow too long, or a rich text whose link reads as missing.
     *
     * @param node          the content item, read with the calling user's session in the target language
     * @param propertyNames the properties to count
     * @param request       what to replace
     * @return the properties and the occurrences the replacement changes
     * @throws RepositoryException when a value cannot be read, or when a rich text that changes has a missing link
     */
    public static Count count(JCRNodeWrapper node, Collection<String> propertyNames, Request request) throws RepositoryException {
        int properties = 0;
        int occurrences = 0;
        for (String name : propertyNames) {
            TextFields.Kind kind = TextFields.kindOf(node, name);
            if (kind != null && node.hasProperty(name)) {
                int changed = countProperty(node.getProperty(name), kind, request);
                if (changed > 0) {
                    requireNoMissingTarget(node, name);
                    properties++;
                    occurrences += changed;
                }
            }
        }
        return new Count(properties, occurrences);
    }

    private static int countProperty(JCRPropertyWrapper property, TextFields.Kind kind, Request request) throws RepositoryException {
        Value[] values = property.isMultiple() ? property.getValues() : new Value[]{property.getValue()};
        int occurrences = 0;
        for (Value value : values) {
            occurrences += TextReplacer.count(value == null ? null : value.getString(), request.term, request.replacement, request.mode,
                    request.wholeWord, kind, request.regexBudget);
        }
        return occurrences;
    }

    private static void replaceProperty(JCRNodeWrapper node, JCRPropertyWrapper property, TextFields.Kind kind,
                                        Request request, boolean write, List<Change> changes) throws RepositoryException {
        String name = property.getName();
        if (property.isMultiple()) {
            Value[] values = property.getValues();
            String[] oldValues = new String[values.length];
            String[] newValues = new String[values.length];
            int occurrences = 0;
            for (int i = 0; i < values.length; i++) {
                oldValues[i] = values[i] == null ? null : values[i].getString();
                TextReplacer.Result result = TextReplacer.apply(oldValues[i], request.term, request.replacement, request.mode, request.wholeWord, kind,
                        request.regexBudget);
                newValues[i] = result.getValue();
                occurrences += result.getOccurrences();
            }
            if (!Arrays.equals(oldValues, newValues)) {
                List<String> links = linksToKeep(node, name);
                if (write) {
                    node.setProperty(name, newValues);
                    requireLinksKept(node, name, links);
                }
                changes.add(new Change(name, String.join("\n", oldValues), String.join("\n", newValues), occurrences));
            }
            return;
        }

        String oldValue = property.getString();
        TextReplacer.Result result = TextReplacer.apply(oldValue, request.term, request.replacement, request.mode, request.wholeWord, kind,
                request.regexBudget);
        String newValue = result.getValue();
        if (!Objects.equals(oldValue, newValue)) {
            List<String> links = linksToKeep(node, name);
            if (write) {
                node.setProperty(name, newValue);
                requireLinksKept(node, name, links);
            }
            changes.add(new Change(name, oldValue, newValue, result.getOccurrences()));
        }
    }

    /**
     * The links of the property, which a write must keep. Fails when a link reads as missing.
     */
    private static List<String> linksToKeep(JCRNodeWrapper node, String name) throws RepositoryException {
        requireNoMissingTarget(node, name);
        return RichTextLinks.links(node, name);
    }

    /** Fails when a link of the property reads as missing: a write of the value read would remove it. */
    private static void requireNoMissingTarget(JCRNodeWrapper node, String name) throws RepositoryException {
        if (RichTextLinks.hasMissingTarget(node, name)) {
            throw new ConstraintViolationException("The property " + name + " links to an item or an image that no longer exists,"
                    + " and a replacement would remove the link: fix the link in the editor first");
        }
    }

    /** Fails when the value set changed the links: Jahia stores them as the value is set, before the save. */
    private static void requireLinksKept(JCRNodeWrapper node, String name, List<String> links) throws RepositoryException {
        if (!links.equals(RichTextLinks.links(node, name))) {
            throw new ConstraintViolationException("The replacement would change a link or an image of the property " + name
                    + ": nothing is saved for this item");
        }
    }
}
