package org.jahia.modules.searchandreplace.service;

import org.apache.commons.lang.StringUtils;
import org.jahia.services.content.JCRNodeWrapper;

import javax.jcr.RepositoryException;
import javax.jcr.lock.LockException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Tells whether a content item is locked against the user of its session, as jContent shows it with a lock: by a
 * publication workflow, by a mark for deletion, or by another user. Jahia's own check of the item and of its
 * translation in the language of the session decides. A replacement also refuses a lock that the user holds. A write of a
 * translated text passes the lock of the item itself, so the replacement asks here first. Stateless; a call must
 * stay on the thread that owns the session.
 */
public final class ItemLocks {

    /** What locks an item, as Jahia names it in {@code j:lockTypes}, {@code owner:type}. */
    public enum Kind {
        /** A publication workflow waits for approval: Jahia's {@code validation} lock. */
        PUBLICATION_WORKFLOW,
        /** The item is marked for deletion: Jahia's {@code deletion} lock. */
        MARKED_FOR_DELETION,
        /** Another lock, such as an editor's: Jahia's {@code user} lock. */
        OTHER,
        /** A lock that the user of the session holds: Jahia lets the user write, and the replacement refuses it. */
        MINE
    }

    /** Thrown when the user of the session may not change a locked item; nothing of the item changes. */
    public static final class ItemLockedException extends LockException {
        private static final long serialVersionUID = 1L;

        private final transient Kind kind;

        ItemLockedException(Kind kind) {
            super(messageOf(kind));
            this.kind = kind;
        }

        /** @return what locks the item */
        public Kind getKind() {
            return kind;
        }
    }

    private static final String WORKFLOW_LOCK = "validation";
    private static final String DELETION_LOCK = "deletion";

    private ItemLocks() {
    }

    /**
     * The lock that keeps the user of the session from changing the item, or {@code null} when there is none.
     *
     * @param node the content item, read with the calling user's session in the target language
     * @return what locks the item, or {@code null}
     * @throws RepositoryException when the locks cannot be read
     */
    public static Kind lockOf(JCRNodeWrapper node) throws RepositoryException {
        try {
            node.checkLock();
            return null;
        } catch (LockException e) {
            return kindOfLocks(locksOf(node));
        }
    }

    /**
     * Fails when the item holds a lock: against the user of the session, or held by that user.
     *
     * @throws ItemLockedException when it does
     */
    public static void requireUnlocked(JCRNodeWrapper node) throws RepositoryException {
        Kind kind = lockOf(node);
        if (kind == null && !locksOf(node).isEmpty()) {
            kind = Kind.MINE;
        }
        if (kind != null) {
            throw new ItemLockedException(kind);
        }
    }

    /**
     * The locks of the item and of its translation in the language of the session, as Jahia names them in
     * {@code j:lockTypes}: {@code owner:type}, such as {@code root:user} or {@code root:validation}. Empty when the item
     * holds no lock.
     */
    public static List<String> locksOf(JCRNodeWrapper node) throws RepositoryException {
        Locale locale = node.getSession().getLocale();
        List<String> locks = new ArrayList<>();
        for (Map.Entry<String, List<String>> entry : node.getLockInfos().entrySet()) {
            if (entry.getKey() == null || (locale != null && entry.getKey().equals(locale.toString()))) {
                locks.addAll(entry.getValue());
            }
        }
        return locks;
    }

    /** The owner of a lock of {@link #locksOf}: the part before the type. */
    public static String ownerOf(String lock) {
        return StringUtils.substringBeforeLast(lock, ":").trim();
    }

    /** What locks of {@link #locksOf} are: a publication workflow first, then a mark for deletion, or another lock. */
    public static Kind kindOfLocks(Collection<String> locks) {
        List<String> types = new ArrayList<>();
        for (String lock : locks) {
            types.add(typeOf(lock));
        }
        return kindOf(types);
    }

    private static String typeOf(String lock) {
        return StringUtils.substringAfterLast(lock, ":").trim();
    }


    /** A workflow first: an item marked for deletion may also wait for the approval of that deletion. */
    static Kind kindOf(Collection<String> lockTypes) {
        if (lockTypes.contains(WORKFLOW_LOCK)) {
            return Kind.PUBLICATION_WORKFLOW;
        }
        if (lockTypes.contains(DELETION_LOCK)) {
            return Kind.MARKED_FOR_DELETION;
        }
        return Kind.OTHER;
    }

    private static String messageOf(Kind kind) {
        switch (kind) {
            case PUBLICATION_WORKFLOW:
                return "This item waits for publication approval: replace once the workflow ends";
            case MARKED_FOR_DELETION:
                return "This item is marked for deletion: restore it in jContent before you replace";
            case MINE:
                return "You locked this item: unlock it in jContent before you replace";
            default:
                return "This item is locked by another user: replace once it is unlocked";
        }
    }
}
