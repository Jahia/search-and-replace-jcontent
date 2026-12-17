package org.jahia.modules.searchandreplace.graphql;

import org.jahia.modules.searchandreplace.graphql.model.GqlLockKind;
import org.jahia.modules.searchandreplace.graphql.model.GqlLockStatus;
import org.jahia.modules.searchandreplace.service.ItemLocks;
import org.jahia.services.content.JCRNodeWrapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import javax.jcr.RepositoryException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Reads the lock of an item for the user of its session, in the language of the session: the locks of the item and of
 * its translation, as {@link ItemLocks} reads them for a replacement.
 */
final class LockStatuses {

    private static final Logger logger = LoggerFactory.getLogger(LockStatuses.class);

    /** The lock of an item: its status, what locks it, and the users who hold a user lock. */
    static final class Lock {
        static final Lock NONE = new Lock(GqlLockStatus.NOT_LOCKED, null, Collections.emptyList());

        final GqlLockStatus status;
        final GqlLockKind kind;
        final List<String> owners;

        Lock(GqlLockStatus status, GqlLockKind kind, List<String> owners) {
            this.status = status;
            this.kind = kind;
            this.owners = owners;
        }
    }

    private LockStatuses() {
    }

    /** The lock of the item. A lock that cannot be read counts as a lock, as the replacement counts it. */
    static Lock read(JCRNodeWrapper item) {
        try {
            return of(ItemLocks.locksOf(item), ItemLocks.lockOf(item));
        } catch (RepositoryException e) {
            logger.warn("Cannot read the locks of {}: {}", item.getPath(), e.getMessage());
            return new Lock(GqlLockStatus.LOCKED, null, Collections.emptyList());
        }
    }

    /**
     * The lock for the locks of an item, {@code owner:type}, and for what keeps the user from changing it, or
     * {@code null} when nothing does.
     */
    static Lock of(List<String> locks, ItemLocks.Kind against) {
        if (against == null && locks.isEmpty()) {
            return Lock.NONE;
        }
        GqlLockStatus status = against == null ? GqlLockStatus.LOCKED_BY_ME : GqlLockStatus.LOCKED;
        return new Lock(status, kindOf(against != null ? against : ItemLocks.kindOfLocks(locks)), userOwners(locks));
    }

    private static GqlLockKind kindOf(ItemLocks.Kind kind) {
        switch (kind) {
            case PUBLICATION_WORKFLOW:
                return GqlLockKind.PUBLICATION_WORKFLOW;
            case MARKED_FOR_DELETION:
                return GqlLockKind.MARKED_FOR_DELETION;
            default:
                return GqlLockKind.USER;
        }
    }

    /** Each user who holds a lock that is not a workflow's or a deletion's, once. */
    private static List<String> userOwners(List<String> locks) {
        List<String> owners = new ArrayList<>();
        for (String lock : locks) {
            String owner = ItemLocks.ownerOf(lock);
            if (ItemLocks.kindOfLocks(Collections.singletonList(lock)) == ItemLocks.Kind.OTHER && !owner.isEmpty()
                    && !owners.contains(owner)) {
                owners.add(owner);
            }
        }
        return owners;
    }
}
