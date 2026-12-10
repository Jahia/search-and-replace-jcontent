package org.jahia.modules.searchandreplace.graphql;

import org.jahia.modules.searchandreplace.graphql.model.GqlWorkInProgress;
import org.junit.Test;

import java.util.Arrays;
import java.util.Collections;

import static org.junit.Assert.assertEquals;

public class WorkInProgressStatusesTest {

    @Test
    public void allContentIsInProgressInEveryLanguage() {
        assertEquals(GqlWorkInProgress.ALL_CONTENT, WorkInProgressStatuses.of("ALL_CONTENT", Collections.emptyList(), "fr"));
    }

    @Test
    public void languagesAreInProgressInTheLanguagesTheyName() {
        assertEquals(GqlWorkInProgress.LANGUAGE, WorkInProgressStatuses.of("LANGUAGES", Arrays.asList("en", "fr"), "fr"));
        assertEquals(GqlWorkInProgress.OFF, WorkInProgressStatuses.of("LANGUAGES", Collections.singletonList("fr"), "en"));
    }

    @Test
    public void noStatusOrADisabledOneIsOff() {
        assertEquals(GqlWorkInProgress.OFF, WorkInProgressStatuses.of(null, Collections.emptyList(), "en"));
        assertEquals(GqlWorkInProgress.OFF, WorkInProgressStatuses.of("DISABLED", Collections.singletonList("en"), "en"));
    }
}
