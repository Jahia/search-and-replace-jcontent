package org.jahia.modules.searchandreplace.graphql;

import org.jahia.api.Constants;
import org.jahia.modules.searchandreplace.graphql.model.GqlWorkInProgress;
import org.jahia.services.content.JCRNodeWrapper;

import javax.jcr.RepositoryException;
import javax.jcr.Value;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.List;

/**
 * Reads the work in progress of an item in a language, as jContent shows it in its lists: every language with the
 * shared properties, or the languages that the item names.
 */
final class WorkInProgressStatuses {

    private WorkInProgressStatuses() {
    }

    /** The work in progress of the item in the language. */
    static GqlWorkInProgress read(JCRNodeWrapper item, String language) throws RepositoryException {
        String status = item.hasProperty(Constants.WORKINPROGRESS_STATUS) ? item.getProperty(Constants.WORKINPROGRESS_STATUS).getString() : null;
        return of(status, languagesOf(item), language);
    }

    /** The languages that an item in work in progress per language names, such as en and fr. */
    static List<String> languagesOf(JCRNodeWrapper item) throws RepositoryException {
        if (!item.hasProperty(Constants.WORKINPROGRESS_LANGUAGES)) {
            return Collections.emptyList();
        }
        List<String> languages = new ArrayList<>();
        for (Value value : item.getProperty(Constants.WORKINPROGRESS_LANGUAGES).getValues()) {
            languages.add(value.getString());
        }
        return languages;
    }

    /** The work in progress in the language, for the status and the languages that Jahia stores on the item. */
    static GqlWorkInProgress of(String status, Collection<String> languages, String language) {
        if (Constants.WORKINPROGRESS_STATUS_ALLCONTENT.equals(status)) {
            return GqlWorkInProgress.ALL_CONTENT;
        }
        if (Constants.WORKINPROGRESS_STATUS_LANG.equals(status) && languages.contains(language)) {
            return GqlWorkInProgress.LANGUAGE;
        }
        return GqlWorkInProgress.OFF;
    }
}
