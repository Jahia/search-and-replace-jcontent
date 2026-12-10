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
 * link reads as missing is refused, and a write that would change the target of a link fails. An item locked against
 * the user ({@link ItemLocks}) is refused before any value is read. Each refusal names its property
 * ({@link PropertyRefusedException}) or its lock ({@link ItemLocks.ItemLockedException}).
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
        private final boolean keepCase;
        private final TextReplacer.RegexBudget regexBudget = new TextReplacer.RegexBudget();

        /**
         * @param term        the term to find, not empty
         * @param replacement the replacement, {@code null} is an empty string
         * @param mode        how the term is matched
         * @param wholeWord   whether an occurrence inside a longer word is left as it is
         * @param keepCase    whether each occurrence gets the replacement in its own case, instead of as typed
         */
        public Request(String term, String replacement, TextReplacer.Mode mode, boolean wholeWord, boolean keepCase) {
            this.term = term;
            this.replacement = replacement;
            this.mode = mode;
            this.wholeWord = wholeWord;
            this.keepCase = keepCase;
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
        private final List<TextReplacer.Range> written;

        Change(String propertyName, String oldValue, String newValue, int occurrences, List<TextReplacer.Range> written) {
            this.propertyName = propertyName;
            this.oldValue = oldValue;
            this.newValue = newValue;
            this.occurrences = occurrences;
            this.written = written;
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

        /** @return the parts of {@link #getNewValue()} that the replacement writes, in order */
        public List<TextReplacer.Range> getWritten() {
            return written;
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

    /** Thrown when one property keeps the replacement from changing the item; nothing of the item changes. */
    public static final class PropertyRefusedException extends ConstraintViolationException {
        private static final long serialVersionUID = 1L;

        /** Why the property is refused. */
        public enum Reason {
            /** The new value would pass the most characters that {@link TextReplacer} allows. */
            VALUE_TOO_LONG,
            /** A link or an image of the rich text points to an item that no longer exists: a write would remove it. */
            MISSING_LINK_TARGET,
            /** The new value would change a link or an image of the rich text. */
            LINK_CHANGED
        }

        private final transient Reason reason;
        private final String propertyName;
        private final long maxLength;

        private PropertyRefusedException(Reason reason, String propertyName, long maxLength, String message) {
            super(message);
            this.reason = reason;
            this.propertyName = propertyName;
            this.maxLength = maxLength;
        }

        /** @return why the property is refused */
        public Reason getReason() {
            return reason;
        }

        /** @return the name of the property */
        public String getPropertyName() {
            return propertyName;
        }

        /** @return the most characters the value may hold, for {@link Reason#VALUE_TOO_LONG}; 0 otherwise */
        public long getMaxLength() {
            return maxLength;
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
     * @throws RepositoryException when the item is locked against the user, when a value cannot be read or written
     *                             (missing right), would grow too long, or would remove or change a link of a rich
     *                             text; nothing is saved, and the caller discards the changes of the session
     */
    public static List<Change> apply(JCRNodeWrapper node, Collection<String> propertyNames, Request request, boolean write)
            throws RepositoryException {
        ItemLocks.requireUnlocked(node);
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
     * property counts when the replacement changes an occurrence in it. It fails where a preview fails: on a locked item,
     * a value it cannot read, a value that would grow too long, or a rich text whose link reads as missing.
     *
     * @param node          the content item, read with the calling user's session in the target language
     * @param propertyNames the properties to count
     * @param request       what to replace
     * @return the properties and the occurrences the replacement changes
     * @throws RepositoryException when the item is locked against the user, when a value cannot be read or would grow
     *                             too long, or when a rich text that changes has a missing link
     */
    public static Count count(JCRNodeWrapper node, Collection<String> propertyNames, Request request) throws RepositoryException {
        ItemLocks.requireUnlocked(node);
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
        try {
            for (Value value : values) {
                occurrences += TextReplacer.count(value == null ? null : value.getString(), request.term, request.replacement, request.mode,
                        request.wholeWord, request.keepCase, kind, request.regexBudget);
            }
        } catch (TextReplacer.ValueTooLongException e) {
            throw tooLong(property.getName(), e);
        }
        return occurrences;
    }

    private static PropertyRefusedException tooLong(String name, TextReplacer.ValueTooLongException e) {
        return new PropertyRefusedException(PropertyRefusedException.Reason.VALUE_TOO_LONG, name, e.getMaxLength(),
                "The replacement would make the property " + name + " longer than " + e.getMaxLength()
                        + " characters: use a shorter replacement term");
    }

    private static void replaceProperty(JCRNodeWrapper node, JCRPropertyWrapper property, TextFields.Kind kind,
                                        Request request, boolean write, List<Change> changes) throws RepositoryException {
        try {
            replaceValues(node, property, kind, request, write, changes);
        } catch (TextReplacer.ValueTooLongException e) {
            throw tooLong(property.getName(), e);
        }
    }

    private static void replaceValues(JCRNodeWrapper node, JCRPropertyWrapper property, TextFields.Kind kind,
                                      Request request, boolean write, List<Change> changes) throws RepositoryException {
        String name = property.getName();
        if (property.isMultiple()) {
            Value[] values = property.getValues();
            String[] oldValues = new String[values.length];
            String[] newValues = new String[values.length];
            int occurrences = 0;
            List<TextReplacer.Range> written = new ArrayList<>();
            int offset = 0;
            for (int i = 0; i < values.length; i++) {
                oldValues[i] = values[i] == null ? null : values[i].getString();
                TextReplacer.Result result = TextReplacer.apply(oldValues[i], request.term, request.replacement, request.mode, request.wholeWord,
                        request.keepCase, kind, request.regexBudget);
                newValues[i] = result.getValue();
                occurrences += result.getOccurrences();
                // The values are joined with a line break, as String.join writes them
                for (TextReplacer.Range range : result.getWritten()) {
                    written.add(range.shifted(offset));
                }
                offset += String.valueOf(newValues[i]).length() + 1;
            }
            if (!Arrays.equals(oldValues, newValues)) {
                List<String> links = linksToKeep(node, name);
                if (write) {
                    node.setProperty(name, newValues);
                    requireLinksKept(node, name, links);
                }
                changes.add(new Change(name, String.join("\n", oldValues), String.join("\n", newValues), occurrences, written));
            }
            return;
        }

        String oldValue = property.getString();
        TextReplacer.Result result = TextReplacer.apply(oldValue, request.term, request.replacement, request.mode, request.wholeWord,
                request.keepCase, kind, request.regexBudget);
        String newValue = result.getValue();
        if (!Objects.equals(oldValue, newValue)) {
            List<String> links = linksToKeep(node, name);
            if (write) {
                node.setProperty(name, newValue);
                requireLinksKept(node, name, links);
            }
            changes.add(new Change(name, oldValue, newValue, result.getOccurrences(), result.getWritten()));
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
            throw new PropertyRefusedException(PropertyRefusedException.Reason.MISSING_LINK_TARGET, name, 0, "The property " + name
                    + " links to an item or an image that no longer exists, and a replacement would remove the link: fix the link in"
                    + " the editor first");
        }
    }

    /** Fails when the value set changed the links: Jahia stores them as the value is set, before the save. */
    private static void requireLinksKept(JCRNodeWrapper node, String name, List<String> links) throws RepositoryException {
        if (!links.equals(RichTextLinks.links(node, name))) {
            throw new PropertyRefusedException(PropertyRefusedException.Reason.LINK_CHANGED, name, 0,
                    "The replacement would change a link or an image of the property " + name + ": nothing is saved for this item");
        }
    }
}
