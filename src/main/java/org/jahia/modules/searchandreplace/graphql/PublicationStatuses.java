package org.jahia.modules.searchandreplace.graphql;

import org.jahia.modules.searchandreplace.graphql.model.GqlPublicationStatus;
import org.jahia.osgi.BundleUtils;
import org.jahia.services.content.ComplexPublicationService;
import org.jahia.services.content.JCRNodeWrapper;
import org.jahia.services.content.PublicationInfo;

import javax.jcr.RepositoryException;

/**
 * Reads the publication status of an item in a language, as jContent shows it on the left edge of a row in its lists:
 * an item marked for deletion first, then the aggregated publication status of the item alone, without the items
 * below it and its references.
 */
final class PublicationStatuses {

    private static final String MARKED_FOR_DELETION = "jmix:markedForDeletion";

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
}
