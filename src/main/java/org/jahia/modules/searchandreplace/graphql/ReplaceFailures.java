package org.jahia.modules.searchandreplace.graphql;

import org.jahia.modules.searchandreplace.graphql.model.GqlFailureReason;
import org.jahia.modules.searchandreplace.graphql.model.GqlReplaceError;
import org.jahia.modules.searchandreplace.service.ItemLocks;
import org.jahia.modules.searchandreplace.service.ReplaceEngine;
import org.jahia.modules.searchandreplace.service.TextReplacer;
import org.jahia.services.content.JCRNodeWrapper;

import javax.jcr.AccessDeniedException;
import javax.jcr.ItemNotFoundException;
import javax.jcr.lock.LockException;

/**
 * Tells why a selected item failed, from what the preview or the replacement threw, so the UI writes the message in its
 * own language and names the property at fault.
 */
final class ReplaceFailures {

    private ReplaceFailures() {
    }

    /**
     * @param uuid the item as the caller named it
     * @param node the item, or {@code null} when it could not be read
     * @param e    what the preview or the replacement threw
     * @return the failure, with the server's message
     */
    static GqlReplaceError of(String uuid, JCRNodeWrapper node, Exception e) {
        GqlReplaceError error = new GqlReplaceError(uuid, e.getMessage(), node != null ? node.getPath() : null);
        if (e instanceof ItemLocks.ItemLockedException) {
            error.setReason(failureOf(((ItemLocks.ItemLockedException) e).getKind()));
        } else if (e instanceof ReplaceEngine.PropertyRefusedException) {
            ReplaceEngine.PropertyRefusedException refusal = (ReplaceEngine.PropertyRefusedException) e;
            error.setReason(failureOf(refusal.getReason()));
            error.setProperty(refusal.getPropertyName());
            error.setPropertyLabel(node != null ? SearchAndReplaceQueries.propertyLabel(node, refusal.getPropertyName()) : null);
            if (refusal.getReason() == ReplaceEngine.PropertyRefusedException.Reason.VALUE_TOO_LONG) {
                error.setMaxLength(refusal.getMaxLength());
            }
        } else if (e instanceof LockException) {
            error.setReason(GqlFailureReason.LOCKED);
        } else if (e instanceof TextReplacer.RegexTimeoutException) {
            error.setReason(GqlFailureReason.REGEX_TIMEOUT);
        } else if (e instanceof ItemNotFoundException) {
            error.setReason(GqlFailureReason.NOT_FOUND);
        } else if (e instanceof AccessDeniedException) {
            error.setReason(GqlFailureReason.ACCESS_DENIED);
        }
        return error;
    }

    private static GqlFailureReason failureOf(ItemLocks.Kind kind) {
        switch (kind) {
            case PUBLICATION_WORKFLOW:
                return GqlFailureReason.PUBLICATION_WORKFLOW;
            case MARKED_FOR_DELETION:
                return GqlFailureReason.MARKED_FOR_DELETION;
            case MINE:
                return GqlFailureReason.LOCKED_BY_ME;
            default:
                return GqlFailureReason.LOCKED;
        }
    }

    private static GqlFailureReason failureOf(ReplaceEngine.PropertyRefusedException.Reason reason) {
        switch (reason) {
            case VALUE_TOO_LONG:
                return GqlFailureReason.VALUE_TOO_LONG;
            case MISSING_LINK_TARGET:
                return GqlFailureReason.MISSING_LINK_TARGET;
            default:
                return GqlFailureReason.LINK_CHANGED;
        }
    }
}
