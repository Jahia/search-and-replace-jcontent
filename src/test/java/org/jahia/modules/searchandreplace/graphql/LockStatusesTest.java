package org.jahia.modules.searchandreplace.graphql;

import org.jahia.modules.searchandreplace.graphql.model.GqlLockKind;
import org.jahia.modules.searchandreplace.graphql.model.GqlLockStatus;
import org.jahia.modules.searchandreplace.service.ItemLocks;
import org.junit.Test;

import java.util.Arrays;
import java.util.Collections;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

public class LockStatusesTest {

    @Test
    public void anItemWithNoLockIsNotLocked() {
        LockStatuses.Lock lock = LockStatuses.of(Collections.emptyList(), null);
        assertEquals(GqlLockStatus.NOT_LOCKED, lock.status);
        assertNull(lock.kind);
        assertTrue(lock.owners.isEmpty());
    }

    @Test
    public void aLockThatTheUserMayPassIsLockedByMe() {
        LockStatuses.Lock lock = LockStatuses.of(Collections.singletonList("root:user"), null);
        assertEquals(GqlLockStatus.LOCKED_BY_ME, lock.status);
        assertEquals(GqlLockKind.USER, lock.kind);
        assertEquals(Collections.singletonList("root"), lock.owners);
    }

    @Test
    public void aLockOfAnotherUserNamesItsOwnersOnce() {
        LockStatuses.Lock lock = LockStatuses.of(Arrays.asList("snr-editor:user", "snr-editor:user", "snr-admin:user"), ItemLocks.Kind.OTHER);
        assertEquals(GqlLockStatus.LOCKED, lock.status);
        assertEquals(GqlLockKind.USER, lock.kind);
        assertEquals(Arrays.asList("snr-editor", "snr-admin"), lock.owners);
    }

    @Test
    public void aWorkflowOrADeletionLockNamesNoUser() {
        LockStatuses.Lock workflow = LockStatuses.of(Collections.singletonList("root:validation"), ItemLocks.Kind.PUBLICATION_WORKFLOW);
        assertEquals(GqlLockKind.PUBLICATION_WORKFLOW, workflow.kind);
        assertTrue(workflow.owners.isEmpty());
        LockStatuses.Lock deletion = LockStatuses.of(Collections.singletonList("root:deletion"), ItemLocks.Kind.MARKED_FOR_DELETION);
        assertEquals(GqlLockStatus.LOCKED, deletion.status);
        assertEquals(GqlLockKind.MARKED_FOR_DELETION, deletion.kind);
        assertTrue(deletion.owners.isEmpty());
    }
}
