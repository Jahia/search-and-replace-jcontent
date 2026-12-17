package org.jahia.modules.searchandreplace.graphql;

import org.jahia.modules.searchandreplace.graphql.model.GqlPublicationStatus;
import org.jahia.services.content.PublicationInfo;
import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

public class PublicationStatusesTest {

    @Test
    public void theFiveStatusesOfJContentHaveAValue() {
        assertEquals(GqlPublicationStatus.NEVER_PUBLISHED, PublicationStatuses.of(PublicationInfo.NOT_PUBLISHED));
        assertEquals(GqlPublicationStatus.UNPUBLISHED, PublicationStatuses.of(PublicationInfo.UNPUBLISHED));
        assertEquals(GqlPublicationStatus.MARKED_FOR_DELETION, PublicationStatuses.of(PublicationInfo.MARKED_FOR_DELETION));
        assertEquals(GqlPublicationStatus.PUBLISHED, PublicationStatuses.of(PublicationInfo.PUBLISHED));
        assertEquals(GqlPublicationStatus.MODIFIED, PublicationStatuses.of(PublicationInfo.MODIFIED));
    }

    @Test
    public void anotherStatusHasNone() {
        for (int status : new int[]{PublicationInfo.MANDATORY_LANGUAGE_UNPUBLISHABLE, PublicationInfo.LIVE_MODIFIED,
                PublicationInfo.LIVE_ONLY, PublicationInfo.CONFLICT, PublicationInfo.MANDATORY_LANGUAGE_VALID, PublicationInfo.DELETED}) {
            assertNull(String.valueOf(status), PublicationStatuses.of(status));
        }
    }
}
