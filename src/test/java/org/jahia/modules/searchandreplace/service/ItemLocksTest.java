package org.jahia.modules.searchandreplace.service;

import org.junit.Test;

import java.util.Arrays;
import java.util.Collections;

import static org.junit.Assert.assertEquals;

public class ItemLocksTest {

    @Test
    public void aWorkflowLockIsAPublicationWorkflow() {
        assertEquals(ItemLocks.Kind.PUBLICATION_WORKFLOW, ItemLocks.kindOf(Collections.singletonList("validation")));
    }

    @Test
    public void aDeletionLockIsAMarkForDeletion() {
        assertEquals(ItemLocks.Kind.MARKED_FOR_DELETION, ItemLocks.kindOf(Collections.singletonList("deletion")));
    }

    @Test
    public void aDeletionThatWaitsForApprovalIsAPublicationWorkflow() {
        assertEquals(ItemLocks.Kind.PUBLICATION_WORKFLOW, ItemLocks.kindOf(Arrays.asList("deletion", "validation")));
    }

    @Test
    public void anEditorsLockOrNoReadableTypeIsAnotherLock() {
        assertEquals(ItemLocks.Kind.OTHER, ItemLocks.kindOf(Collections.singletonList("user")));
        assertEquals(ItemLocks.Kind.OTHER, ItemLocks.kindOf(Collections.emptyList()));
    }

    @Test
    public void aLockNamesItsOwnerAndItsKind() {
        assertEquals("snr-editor", ItemLocks.ownerOf("snr-editor:user"));
        assertEquals(ItemLocks.Kind.PUBLICATION_WORKFLOW, ItemLocks.kindOfLocks(Arrays.asList("root:deletion", "root:validation")));
        assertEquals(ItemLocks.Kind.OTHER, ItemLocks.kindOfLocks(Collections.singletonList("root:user")));
    }

    @Test
    public void theMessageSaysWhatToDo() {
        assertEquals("This item waits for publication approval: replace once the workflow ends",
                new ItemLocks.ItemLockedException(ItemLocks.Kind.PUBLICATION_WORKFLOW).getMessage());
        assertEquals("This item is locked by another user: replace once it is unlocked",
                new ItemLocks.ItemLockedException(ItemLocks.Kind.OTHER).getMessage());
        assertEquals("You locked this item: unlock it in jContent before you replace",
                new ItemLocks.ItemLockedException(ItemLocks.Kind.MINE).getMessage());
    }
}
