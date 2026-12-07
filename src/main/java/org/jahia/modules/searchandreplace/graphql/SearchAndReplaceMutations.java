package org.jahia.modules.searchandreplace.graphql;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLField;
import graphql.annotations.annotationTypes.GraphQLName;
import graphql.annotations.annotationTypes.GraphQLNonNull;
import org.jahia.api.Constants;
import org.jahia.modules.searchandreplace.graphql.model.GqlPropertyRefInput;
import org.jahia.modules.searchandreplace.graphql.model.GqlReplaceResult;
import org.jahia.modules.searchandreplace.graphql.model.GqlReplacementCase;
import org.jahia.modules.searchandreplace.graphql.model.GqlSearchMode;
import org.jahia.modules.searchandreplace.graphql.model.GqlWordMatch;
import org.jahia.modules.searchandreplace.service.ReplaceEngine;
import org.jahia.services.content.JCRNodeWrapper;
import org.jahia.services.content.JCRSessionWrapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import javax.jcr.ItemNotFoundException;
import javax.jcr.RepositoryException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Search and replace write operations, exposed under {@code Mutation.searchAndReplace} only.
 * <p>
 * Runs with the calling user's session in the {@code default} workspace and the target language
 * ({@link SiteAccess}): the caller needs the {@code searchAndReplace} permission on the site, and the
 * repository refuses any node the user may not change. An item locked against the user is refused, as jContent shows it
 * locked, even where Jahia would let a translated text through. The caller names each property to change with
 * its content item, as the search lists them; only those that are text fields change
 * ({@link ReplaceEngine}). Each item is saved on its own: an item that fails (missing right, lock,
 * regular expression timeout, value made too long) is reported and its partial changes discarded, and the
 * others are kept.
 * At most {@value InputValidation#MAX_NODES_PER_REPLACE} items per call. Nothing is published.
 */
@GraphQLName("SearchAndReplaceMutations")
@GraphQLDescription("Search and replace write operations")
public class SearchAndReplaceMutations {

    private static final Logger logger = LoggerFactory.getLogger(SearchAndReplaceMutations.class);

    @GraphQLField
    @GraphQLDescription("Replace text in the given properties, each named with its content item as searchNodes lists them. "
            + "Only text fields change; nothing else of the item, and nothing below it. "
            + "Each item is saved on its own; at most 200 items and 2000 properties per call. "
            + "`searchMode` defaults to CASE_INSENSITIVE; send EXACT_MATCH after a searchNodes call with `matchCase` true. "
            + "`wordMatch` WHOLE_WORD, the default, leaves an occurrence inside a longer word as it is, a REGEX "
            + "match too; send the `wordMatch` of the searchNodes call. "
            + "`replacementCase` AS_TYPED, the default, writes the replacement as typed; KEEP_ORIGINAL writes it in the case of "
            + "each occurrence, with CASE_INSENSITIVE only. "
            + "Requires the searchAndReplace permission on the site.")
    public GqlReplaceResult replaceInNodes(
            @GraphQLName("siteKey") @GraphQLNonNull String siteKey,
            @GraphQLName("properties") @GraphQLNonNull List<GqlPropertyRefInput> properties,
            @GraphQLName("termToReplace") @GraphQLNonNull String termToReplace,
            @GraphQLName("replacementTerm") @GraphQLNonNull String replacementTerm,
            @GraphQLName("language") @GraphQLNonNull String language,
            @GraphQLName("searchMode") GqlSearchMode searchMode,
            @GraphQLName("wordMatch") GqlWordMatch wordMatch,
            @GraphQLName("replacementCase") GqlReplacementCase replacementCase
    ) throws RepositoryException {
        String validatedSiteKey = InputValidation.validateSiteKey(siteKey);
        String normalizedLanguage = InputValidation.normalizeLanguage(language);
        String normalizedTerm = InputValidation.normalizeSearchTerm(termToReplace);
        ReplaceEngine.Request request = new ReplaceEngine.Request(normalizedTerm, replacementTerm,
                InputValidation.toMode(searchMode, normalizedTerm), GqlWordMatch.isWholeWord(wordMatch),
                GqlReplacementCase.isKeepOriginal(replacementCase));
        Map<String, Set<String>> propertiesByNode = InputValidation.groupProperties(properties);

        JCRSessionWrapper session = SiteAccess.openEditSession(normalizedLanguage);
        SiteAccess.requirePermission(session, validatedSiteKey);

        GqlReplaceResult result = new GqlReplaceResult();
        result.setSuccessfulNodes(new ArrayList<>());
        result.setFailedNodes(new ArrayList<>());
        result.setTotalPropertiesUpdated(0);
        result.setErrors(new ArrayList<>());

        if (propertiesByNode.isEmpty() || normalizedTerm.isEmpty()) {
            return result;
        }

        for (Map.Entry<String, Set<String>> entry : propertiesByNode.entrySet()) {
            String uuid = entry.getKey();
            JCRNodeWrapper node = null;
            try {
                node = getNodeInSite(session, uuid, validatedSiteKey);
                int propsUpdated = ReplaceEngine.apply(node, entry.getValue(), request, true).size();
                if (propsUpdated > 0) {
                    session.save();
                    result.getSuccessfulNodes().add(uuid);
                    result.setTotalPropertiesUpdated(result.getTotalPropertiesUpdated() + propsUpdated);
                } else {
                    result.getUnchangedNodes().add(uuid);
                }
            } catch (RepositoryException | RuntimeException e) {
                discardChanges(session);
                result.getFailedNodes().add(uuid);
                result.getErrors().add(ReplaceFailures.of(uuid, node, e));
                logger.warn("Search and replace refused or failed on node {}: {}", uuid, e.getMessage());
                logger.debug("Search and replace failure on node {}", uuid, e);
            }
        }

        logger.info("Search and replace by {} on site {} ({}): {} node(s) updated, {} unchanged, {} failed, {} propert(ies) changed",
                session.getUser().getUsername(), validatedSiteKey, normalizedLanguage, result.getSuccessfulNodes().size(),
                result.getUnchangedNodes().size(), result.getFailedNodes().size(), result.getTotalPropertiesUpdated());
        return result;
    }

    /**
     * Drops the unsaved changes of the node that failed, so the next node starts from a clean session.
     */
    private static void discardChanges(JCRSessionWrapper session) {
        try {
            session.refresh(false);
        } catch (RepositoryException e) {
            logger.warn("Could not discard the changes of a failed replacement: {}", e.getMessage());
        }
    }

    /**
     * Reads a node by identifier with the caller's session and checks that it is an item inside the site. A
     * translation node is not an item: written through it, a value would land in the language of the session.
     *
     * @throws ItemNotFoundException when the node is unreadable, missing, outside the site or a translation node
     *                               (same message)
     */
    static JCRNodeWrapper getNodeInSite(JCRSessionWrapper session, String uuid, String siteKey) throws RepositoryException {
        JCRNodeWrapper node;
        try {
            node = session.getNodeByIdentifier(uuid);
        } catch (ItemNotFoundException e) {
            throw new ItemNotFoundException("Node not found in site: " + uuid);
        }
        if (!node.getPath().startsWith("/sites/" + siteKey + "/") || node.isNodeType(Constants.JAHIANT_TRANSLATION)) {
            throw new ItemNotFoundException("Node not found in site: " + uuid);
        }
        return node;
    }
}
