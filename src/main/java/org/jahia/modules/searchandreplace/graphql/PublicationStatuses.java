package org.jahia.modules.searchandreplace.graphql;

import org.jahia.api.Constants;
import org.jahia.modules.searchandreplace.graphql.model.GqlPublicationStatus;
import org.jahia.osgi.BundleUtils;
import org.jahia.services.content.ComplexPublicationService;
import org.jahia.services.content.JCRNodeWrapper;
import org.jahia.services.content.PublicationInfo;

import javax.jcr.RepositoryException;
import java.util.Calendar;

/**
 * Reads the publication status of an item in a language, as jContent shows it on the left edge of a row in its lists:
 * an item marked for deletion first, then the aggregated publication status of the item alone, without the items
 * below it and its references.
 */
final class PublicationStatuses {

    private static final String MARKED_FOR_DELETION = "jmix:markedForDeletion";
    private static final String MARKED_FOR_DELETION_ROOT = "jmix:markedForDeletionRoot";

    /** Who changed the status of an item last, and when, as jContent names them on the left edge of a row */
    static final class Change {
        static final Change NONE = new Change(null, null);

        final String user;
        final Calendar date;

        Change(String user, Calendar date) {
            this.user = user;
            this.date = date;
        }
    }

    private PublicationStatuses() {
    }

    /**
     * The status of the item in the language, or null for a status that none of {@link GqlPublicationStatus} names,
     * such as a page that cannot be published for a missing mandatory property.
     */
    static GqlPublicationStatus read(JCRNodeWrapper item, String language) throws RepositoryException {
        // A never published item marked for deletion reads NOT_PUBLISHED, and jContent shows it marked for deletion
        if (item.isNodeType(MARKED_FOR_DELETION)) {
            return GqlPublicationStatus.MARKED_FOR_DELETION;
        }
        ComplexPublicationService publication = BundleUtils.getOsgiService(ComplexPublicationService.class, null);
        return of(publication.getAggregatedPublicationInfo(item.getIdentifier(), language, false, false, item.getSession())
                .getPublicationStatus());
    }

    /** The status for a status of {@link PublicationInfo}, or null when none of {@link GqlPublicationStatus} names it. */
    static GqlPublicationStatus of(int publicationStatus) {
        switch (publicationStatus) {
            case PublicationInfo.NOT_PUBLISHED:
                return GqlPublicationStatus.NEVER_PUBLISHED;
            case PublicationInfo.UNPUBLISHED:
                return GqlPublicationStatus.UNPUBLISHED;
            case PublicationInfo.MARKED_FOR_DELETION:
                return GqlPublicationStatus.MARKED_FOR_DELETION;
            case PublicationInfo.PUBLISHED:
                return GqlPublicationStatus.PUBLISHED;
            case PublicationInfo.MODIFIED:
                return GqlPublicationStatus.MODIFIED;
            default:
                return null;
        }
    }

    /**
     * Who set the status and when: the last publication of a published item, the last modification of a modified item,
     * and the mark of the item, or of the ancestor that the editor marked, for an item marked for deletion. An item
     * never published or unpublished has none. A publication or a modification reads the later of the item and of its
     * translation in the language of the search.
     */
    static Change changeOf(GqlPublicationStatus status, JCRNodeWrapper item, JCRNodeWrapper translation) throws RepositoryException {
        if (status == null) {
            return Change.NONE;
        }
        switch (status) {
            case PUBLISHED:
                return latest(item, translation, "j:lastPublished", "j:lastPublishedBy");
            case MODIFIED:
                return latest(item, translation, Constants.JCR_LASTMODIFIED, "jcr:lastModifiedBy");
            case MARKED_FOR_DELETION:
                return deletionOf(item);
            default:
                return Change.NONE;
        }
    }

    private static Change latest(JCRNodeWrapper item, JCRNodeWrapper translation, String dateProperty, String userProperty)
            throws RepositoryException {
        Change own = changeOn(item, dateProperty, userProperty);
        Change translated = translation != null ? changeOn(translation, dateProperty, userProperty) : Change.NONE;
        return own.date == null || (translated.date != null && translated.date.after(own.date)) ? translated : own;
    }

    private static Change changeOn(JCRNodeWrapper node, String dateProperty, String userProperty) throws RepositoryException {
        Calendar date = node.hasProperty(dateProperty) ? node.getProperty(dateProperty).getDate() : null;
        String user = node.hasProperty(userProperty) ? node.getProperty(userProperty).getString() : null;
        return date == null && user == null ? Change.NONE : new Change(user, date);
    }

    // The mark of a subtree sits on its root: an item below it reads the mark of its nearest marked ancestor
    private static Change deletionOf(JCRNodeWrapper item) throws RepositoryException {
        JCRNodeWrapper node = item;
        while (node != null && node.isNodeType(MARKED_FOR_DELETION)) {
            if (node.isNodeType(MARKED_FOR_DELETION_ROOT)) {
                return changeOn(node, "j:deletionDate", "j:deletionUser");
            }
            node = "/".equals(node.getPath()) ? null : node.getParent();
        }
        return Change.NONE;
    }
}
