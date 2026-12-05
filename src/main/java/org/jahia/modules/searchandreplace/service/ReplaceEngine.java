package org.jahia.modules.searchandreplace.service;

import org.jahia.services.content.JCRNodeWrapper;
import org.jahia.services.content.JCRPropertyWrapper;

import javax.jcr.RepositoryException;
import javax.jcr.Value;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Objects;

/**
 * Computes, and optionally writes, the replacement of a term in the named properties of one content
 * item, when they are text fields ({@link TextFields}). Nothing else of the item, and nothing below it,
 * is read or changed.
 * <p>
 * The node must come from a session opened for the calling user and the target language: i18n
 * properties are then read and written in that language, and the repository enforces the user's
 * rights (read, write, per-language write). Nothing is saved here; the caller saves the session.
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
        private final TextReplacer.RegexBudget regexBudget = new TextReplacer.RegexBudget();

        /**
         * @param term        the term to find, not empty
         * @param replacement the replacement, {@code null} is an empty string
         * @param mode        how the term is matched
         */
        public Request(String term, String replacement, TextReplacer.Mode mode) {
            this.term = term;
            this.replacement = replacement;
            this.mode = mode;
        }
    }

    /**
     * One property that the replacement changes.
     */
    public static final class Change {
        private final String nodeIdentifier;
        private final String nodePath;
        private final String propertyName;
        private final String oldValue;
        private final String newValue;
        private final int occurrences;

        Change(String nodeIdentifier, String nodePath, String propertyName, String oldValue, String newValue, int occurrences) {
            this.nodeIdentifier = nodeIdentifier;
            this.nodePath = nodePath;
            this.propertyName = propertyName;
            this.oldValue = oldValue;
            this.newValue = newValue;
            this.occurrences = occurrences;
        }

        /** @return the identifier of the node that holds the property */
        public String getNodeIdentifier() {
            return nodeIdentifier;
        }

        /** @return the path of the node that holds the property */
        public String getNodePath() {
            return nodePath;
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
     * @throws RepositoryException when a value cannot be read or written (missing right, lock); nothing
     *                             is saved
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
                TextReplacer.Result result = TextReplacer.apply(oldValues[i], request.term, request.replacement, request.mode, kind,
                        request.regexBudget);
                newValues[i] = result.getValue();
                occurrences += result.getOccurrences();
            }
            if (!Arrays.equals(oldValues, newValues)) {
                if (write) {
                    node.setProperty(name, newValues);
                }
                changes.add(new Change(node.getIdentifier(), node.getPath(), name,
                        String.join("\n", oldValues), String.join("\n", newValues), occurrences));
            }
            return;
        }

        String oldValue = property.getString();
        TextReplacer.Result result = TextReplacer.apply(oldValue, request.term, request.replacement, request.mode, kind,
                request.regexBudget);
        String newValue = result.getValue();
        if (!Objects.equals(oldValue, newValue)) {
            if (write) {
                node.setProperty(name, newValue);
            }
            changes.add(new Change(node.getIdentifier(), node.getPath(), name, oldValue, newValue, result.getOccurrences()));
        }
    }
}
