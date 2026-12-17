package org.jahia.modules.searchandreplace.graphql;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLField;
import graphql.annotations.annotationTypes.GraphQLName;
import graphql.annotations.annotationTypes.GraphQLNonNull;
import org.apache.commons.lang.StringEscapeUtils;
import org.apache.commons.lang.StringUtils;
import org.jahia.api.Constants;
import org.jahia.modules.searchandreplace.graphql.model.*;
import org.jahia.modules.searchandreplace.service.ReplaceEngine;
import org.jahia.modules.searchandreplace.service.RichTextLinks;
import org.jahia.modules.searchandreplace.service.TextFields;
import org.jahia.modules.searchandreplace.service.TextReplacer;
import org.jahia.modules.searchandreplace.service.Words;
import org.jahia.services.content.*;
import org.jahia.services.content.nodetypes.ExtendedPropertyDefinition;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import javax.jcr.*;
import javax.jcr.nodetype.NoSuchNodeTypeException;
import javax.jcr.nodetype.NodeType;
import javax.jcr.nodetype.NodeTypeManager;
import javax.jcr.nodetype.PropertyDefinition;
import javax.jcr.query.Query;
import javax.jcr.query.QueryManager;
import javax.jcr.query.QueryResult;
import javax.jcr.query.qom.*;
import java.text.Normalizer;
import java.text.SimpleDateFormat;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Read-only search and replace fields, exposed under {@code Query.searchAndReplace}.
 * <p>
 * Every field runs with the calling user's session ({@link SiteAccess}): the search only returns
 * nodes the user can read, and the fields that take a site key require the {@code searchAndReplace}
 * permission on that site. Nothing here writes; the write is {@link SearchAndReplaceMutations}.
 */
@GraphQLName("SearchAndReplaceQueries")
@GraphQLDescription("Search and replace read operations")
public class SearchAndReplaceQueries {

    private static final Logger logger = LoggerFactory.getLogger(SearchAndReplaceQueries.class);
    private static final SimpleDateFormat DATE_FILTER_FORMAT = new SimpleDateFormat("yyyy-MM-dd");
    private static final int MAX_SCAN_CANDIDATES = 250000;
    // Each target costs two reference lookups, outside the scan budget of the hits
    private static final int MAX_REFERENCE_TARGETS = 1000;
    private static final int MAX_TARGET_HITS = 5000;
    // Jahia keeps the system name in this hidden property too: the row names it, and replaceInNodes never changes it
    private static final String SYSTEM_NAME_PROPERTY = "j:nodename";
    private static final Pattern DIACRITICS_PATTERN = Pattern.compile("\\p{M}+");
    /** The right and left single quotation marks and the modifier letter apostrophe, which editors type for an apostrophe. */
    private static final Pattern OTHER_APOSTROPHES = Pattern.compile("[\\u2019\\u2018\\u02BC]");
    private static final char TYPOGRAPHIC_APOSTROPHE = '\u2019';
    /**
     * The words that French, Italian and Catalan elide before a word, and the O of Irish names: the index keeps "d'agence"
     * or "dell'agenzia", with a straight apostrophe, as one word, which a query for "agence" or "agenzia" misses.
     */
    private static final List<String> ELIDED_WORDS = Collections.unmodifiableList(Arrays.asList(
            "c", "d", "j", "l", "m", "n", "s", "t", "v", "qu", "jusqu", "lorsqu", "puisqu", "quoiqu", "presqu", "quelqu",
            "un", "all", "dall", "dell", "nell", "sull", "coll", "pell", "quell", "quest", "bell", "sant", "buon", "nessun",
            "ciascun", "tutt", "anch", "com", "dov", "cos", "ch", "gl", "o"));
    private static final DateTimeFormatter DAY_MONTH_YEAR_SLASH_FORMAT = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter DAY_MONTH_YEAR_DASH_FORMAT = DateTimeFormatter.ofPattern("dd-MM-yyyy");
    private static final DateTimeFormatter MONTH_DAY_YEAR_SLASH_FORMAT = DateTimeFormatter.ofPattern("MM/dd/yyyy");

    @GraphQLField
    @GraphQLDescription("Search for nodes containing a specific term. "
            + "Returns at most `limit` items (default 200, maximum 1000) after skipping `offset` items (maximum 10000), each "
            + "with its matching properties; `truncated` tells that more items exist. `wordMatch` WHOLE_WORD, the default, "
            + "keeps the matches that no letter, digit or underscore touches, such as \"Durin\" in \"Durin's\" and not "
            + "\"dwarve\" in \"Dwarves\": it asks the full-text index, and reads every node of the search scope, the site or "
            + "the path filter, when the index finds no item, as for a word the index skips (\"the\"). PART_OF_WORD finds the "
            + "term inside longer words too, and always reads every node of the search scope (slow on large scopes); with a "
            + "content type filter, the nodes of those types only. Send the same `wordMatch` to previewReplace and "
            + "replaceInNodes. `matchCase` keeps only the matches in the case of the term (default false: any case). "
            + "`matchCase` true pairs with the searchMode EXACT_MATCH of previewReplace and replaceInNodes, and false "
            + "with CASE_INSENSITIVE: the replacement then changes the matches that the search finds replaceable. "
            + "The search treats the straight and the typographic apostrophe as one; a match with the other "
            + "apostrophe is not replaceable (DIFFERENT_SPELLING). "
            + "Requires the searchAndReplace permission on the site.")
    public GqlSearchNodesResult searchNodes(
            @GraphQLName("termToSearch") @GraphQLNonNull String termToSearch,
            @GraphQLName("siteKey") @GraphQLNonNull String siteKey,
            @GraphQLName("language") @GraphQLNonNull String language,
            @GraphQLName("filters") GqlSearchFiltersInput filters,
            @GraphQLName("limit") Integer limit,
            @GraphQLName("offset") Integer offset,
            @GraphQLName("matchCase") Boolean matchCase,
            @GraphQLName("wordMatch") GqlWordMatch wordMatch
    ) throws RepositoryException {
        String normalizedSearchTerm = InputValidation.normalizeSearchTerm(termToSearch);
        String validatedSiteKey = InputValidation.validateSiteKey(siteKey);
        String normalizedLanguage = InputValidation.normalizeLanguage(language);
        GqlSearchFiltersInput safeFilters = InputValidation.sanitizeFilters(filters);
        int maxResults = InputValidation.resolveLimit(limit);
        int skip = InputValidation.resolveOffset(offset);
        TextReplacer.Mode mode = Boolean.TRUE.equals(matchCase) ? TextReplacer.Mode.EXACT_MATCH : TextReplacer.Mode.CASE_INSENSITIVE;

        JCRSessionWrapper session = SiteAccess.openEditSession(normalizedLanguage);
        SiteAccess.requirePermission(session, validatedSiteKey);

        if (StringUtils.isBlank(normalizedSearchTerm)) {
            return new GqlSearchNodesResult(new ArrayList<>(), 0, false);
        }
        requireRegisteredTypes(session, safeFilters);

        String scopePath = InputValidation.resolveSearchScope(safeFilters, validatedSiteKey);
        if (!nodeExists(session, scopePath)) {
            throw InputValidation.invalid("The path filter names no item of the site: " + scopePath);
        }

        QueryManager qm = session.getWorkspace().getQueryManager();
        SearchRun run = new SearchRun(session, normalizedSearchTerm, mode, GqlWordMatch.isWholeWord(wordMatch), safeFilters, normalizedLanguage,
                scopePath, maxResults, skip);
        boolean truncated;
        if (run.wholeWord) {
            Query indexedQuery = buildSearchQuery(qm, session.getValueFactory(), normalizedSearchTerm, scopePath, safeFilters, "nt:base", true);
            NodeIterator hits = execute(indexedQuery, validatedSiteKey, normalizedSearchTerm).getNodes();
            // The index skips common words, such as "the", and finds no item for them
            truncated = hits.hasNext() ? collectResults(run, hits) : scanScope(run, qm, scopePath, validatedSiteKey);
        } else {
            truncated = scanScope(run, qm, scopePath, validatedSiteKey);
        }

        // The items that refer to a hit come after the hits, so an offset still pages through both.
        if (!truncated) {
            if (safeFilters != null && safeFilters.getPath() != null) {
                // The path filter bounds the items that refer, not the items they point to: those are in the whole site.
                Query siteQuery = buildSearchQuery(qm, session.getValueFactory(), normalizedSearchTerm, "/sites/" + validatedSiteKey, null, "nt:base", true);
                collectReferenceTargets(run, siteQuery.execute().getNodes());
            }
            truncated = collectReferrers(run) || run.targetsLeftOver;
        }

        GqlSearchNodesResult result = new GqlSearchNodesResult();
        result.setNodes(run.resultNodes);
        result.setTotalCount(run.resultNodes.size());
        result.setTruncated(truncated);
        return result;
    }

    @GraphQLField
    @GraphQLDescription("Get available node types for filtering. Requires the searchAndReplace permission on the site.")
    public List<GqlNodeTypeInfo> getNodeTypes(@GraphQLName("siteKey") @GraphQLNonNull String siteKey) throws RepositoryException {
        String validatedSiteKey = InputValidation.validateSiteKey(siteKey);
        JCRSessionWrapper session = SiteAccess.openEditSession("en");
        SiteAccess.requirePermission(session, validatedSiteKey);

        List<GqlNodeTypeInfo> nodeTypes = new ArrayList<>();
        String[] commonTypes = {
            "jnt:page", "jnt:contentFolder", "jnt:folder", "jnt:file",
            "jnt:text", "jnt:bigText", "jmix:editorialContent"
        };
        for (String typeName : commonTypes) {
            try {
                NodeType nodeType = session.getWorkspace().getNodeTypeManager().getNodeType(typeName);
                nodeTypes.add(new GqlNodeTypeInfo(typeName, nodeType.getName(), null));
            } catch (NoSuchNodeTypeException e) {
                // Skip
            }
        }
        return nodeTypes;
    }

    @GraphQLField
    @GraphQLDescription("Get properties for a specific node type. Requires the searchAndReplace permission on the site.")
    public List<GqlPropertyInfo> getNodeTypeProperties(@GraphQLName("siteKey") @GraphQLNonNull String siteKey,
                                                       @GraphQLName("nodeType") @GraphQLNonNull String nodeType) throws RepositoryException {
        String validatedSiteKey = InputValidation.validateSiteKey(siteKey);
        String safeNodeType = StringUtils.trimToNull(nodeType);
        if (safeNodeType == null || !InputValidation.NODE_TYPE_PATTERN.matcher(safeNodeType).matches()) {
            throw InputValidation.invalid("Invalid node type");
        }

        JCRSessionWrapper session = SiteAccess.openEditSession("en");
        SiteAccess.requirePermission(session, validatedSiteKey);
        List<GqlPropertyInfo> properties = new ArrayList<>();
        try {
            NodeType nt = session.getWorkspace().getNodeTypeManager().getNodeType(safeNodeType);
            for (PropertyDefinition propDef : nt.getPropertyDefinitions()) {
                String propName = propDef.getName();
                if (!propName.startsWith("jcr:") && !propName.startsWith("j:")) {
                    properties.add(new GqlPropertyInfo(propName, propName, propDef.getRequiredType() + ""));
                }
            }
        } catch (NoSuchNodeTypeException e) {
            logger.warn("Node type not found: {}", safeNodeType);
        }
        return properties;
    }

    @GraphQLField
    @GraphQLDescription("Preview, without writing, how replaceInNodes would change the given properties. "
            + "Same arguments and rules as replaceInNodes; one preview per content item, in the order of the list. A preview "
            + "holds an error and a failure instead of changes when the item is missing, unreadable, outside the site, a "
            + "translation node or locked against the user, or when a value cannot be read or replaced. "
            + "`searchMode` defaults to CASE_INSENSITIVE; send EXACT_MATCH after a searchNodes call with `matchCase` true. "
            + "`wordMatch` WHOLE_WORD, the default, leaves an occurrence inside a longer word as it is, a REGEX match too; send "
            + "the `wordMatch` of the searchNodes call. "
            + "`replacementCase` AS_TYPED, the default, writes the replacement as typed; KEEP_ORIGINAL writes it in the case of "
            + "each occurrence, with CASE_INSENSITIVE only. "
            + "Requires the searchAndReplace permission on the site.")
    public List<GqlReplacePreview> previewReplace(
            @GraphQLName("siteKey") @GraphQLNonNull String siteKey,
            @GraphQLName("properties") @GraphQLNonNull List<GqlPropertyRefInput> properties,
            @GraphQLName("termToReplace") @GraphQLNonNull String termToReplace,
            @GraphQLName("replacementTerm") @GraphQLNonNull String replacementTerm,
            @GraphQLName("language") @GraphQLNonNull String language,
            @GraphQLName("searchMode") GqlSearchMode searchMode,
            @GraphQLName("wordMatch") GqlWordMatch wordMatch,
            @GraphQLName("replacementCase") GqlReplacementCase replacementCase
    ) throws RepositoryException {
        PreviewCall call = openPreview(siteKey, properties, termToReplace, replacementTerm, language, searchMode, wordMatch, replacementCase);
        List<GqlReplacePreview> previews = new ArrayList<>();
        for (Map.Entry<String, Set<String>> entry : call.propertiesByNode.entrySet()) {
            String uuid = entry.getKey();
            GqlReplacePreview preview = new GqlReplacePreview();
            preview.setNodeUuid(uuid);
            JCRNodeWrapper node = null;
            try {
                node = SearchAndReplaceMutations.getNodeInSite(call.session, uuid, call.siteKey);
                preview.setNodePath(node.getPath());
                for (ReplaceEngine.Change change : ReplaceEngine.apply(node, entry.getValue(), call.request, false)) {
                    String name = change.getPropertyName();
                    GqlPropertyPreview propertyPreview = new GqlPropertyPreview(name, change.getOldValue(), change.getNewValue(),
                            propertyLabel(node, name), change.getOccurrences(), isSharedByAllLanguages(node, name));
                    for (TextReplacer.Range range : change.getWritten()) {
                        propertyPreview.getWritten().add(new GqlTextRange(range.getStart(), range.getEnd()));
                    }
                    preview.getPropertyPreviews().add(propertyPreview);
                }
            } catch (RepositoryException | RuntimeException e) {
                preview.setFailure(ReplaceFailures.of(uuid, node, e));
                logger.warn("Search and replace preview failed on node {}: {}", uuid, e.getMessage());
                logger.debug("Search and replace preview failure on node {}", uuid, e);
            }
            previews.add(preview);
        }
        return previews;
    }

    @GraphQLField
    @GraphQLDescription("Sum up, without writing, what replaceInNodes would change in the given properties: the occurrences "
            + "of the term it replaces, the properties and the content items it changes, and the items whose preview holds "
            + "an error. Same arguments, rules and limits as previewReplace; it counts without building the new values. "
            + "Requires the searchAndReplace permission on the site.")
    public GqlReplaceSummary previewReplaceSummary(
            @GraphQLName("siteKey") @GraphQLNonNull String siteKey,
            @GraphQLName("properties") @GraphQLNonNull List<GqlPropertyRefInput> properties,
            @GraphQLName("termToReplace") @GraphQLNonNull String termToReplace,
            @GraphQLName("replacementTerm") @GraphQLNonNull String replacementTerm,
            @GraphQLName("language") @GraphQLNonNull String language,
            @GraphQLName("searchMode") GqlSearchMode searchMode,
            @GraphQLName("wordMatch") GqlWordMatch wordMatch,
            @GraphQLName("replacementCase") GqlReplacementCase replacementCase
    ) throws RepositoryException {
        PreviewCall call = openPreview(siteKey, properties, termToReplace, replacementTerm, language, searchMode, wordMatch, replacementCase);
        int occurrences = 0;
        int changedProperties = 0;
        int items = 0;
        int failedItems = 0;
        for (Map.Entry<String, Set<String>> entry : call.propertiesByNode.entrySet()) {
            String uuid = entry.getKey();
            try {
                JCRNodeWrapper node = SearchAndReplaceMutations.getNodeInSite(call.session, uuid, call.siteKey);
                ReplaceEngine.Count count = ReplaceEngine.count(node, entry.getValue(), call.request);
                if (count.getProperties() > 0) {
                    items++;
                    changedProperties += count.getProperties();
                    occurrences += count.getOccurrences();
                }
            } catch (RepositoryException | RuntimeException e) {
                failedItems++;
                logger.warn("Search and replace preview failed on node {}: {}", uuid, e.getMessage());
                logger.debug("Search and replace preview failure on node {}", uuid, e);
            }
        }
        return new GqlReplaceSummary(occurrences, changedProperties, items, failedItems);
    }

    /** The checked arguments of a preview: the site, the caller's session in the language, each item's properties, the request. */
    private static final class PreviewCall {
        private final String siteKey;
        private final JCRSessionWrapper session;
        private final Map<String, Set<String>> propertiesByNode;
        private final ReplaceEngine.Request request;

        private PreviewCall(String siteKey, JCRSessionWrapper session, Map<String, Set<String>> propertiesByNode,
                            ReplaceEngine.Request request) {
            this.siteKey = siteKey;
            this.session = session;
            this.propertiesByNode = propertiesByNode;
            this.request = request;
        }
    }

    /** Checks the arguments of a preview, opens the caller's session and requires the permission on the site. */
    private static PreviewCall openPreview(String siteKey, List<GqlPropertyRefInput> properties, String termToReplace,
                                           String replacementTerm, String language, GqlSearchMode searchMode, GqlWordMatch wordMatch,
                                           GqlReplacementCase replacementCase)
            throws RepositoryException {
        String validatedSiteKey = InputValidation.validateSiteKey(siteKey);
        String normalizedLanguage = InputValidation.normalizeLanguage(language);
        String normalizedTerm = InputValidation.normalizeSearchTerm(termToReplace);
        if (normalizedTerm.isEmpty()) {
            throw InputValidation.invalid("termToReplace is required");
        }
        Map<String, Set<String>> propertiesByNode = InputValidation.groupProperties(properties);
        ReplaceEngine.Request request = new ReplaceEngine.Request(normalizedTerm, replacementTerm,
                InputValidation.toMode(searchMode, normalizedTerm), GqlWordMatch.isWholeWord(wordMatch),
                GqlReplacementCase.isKeepOriginal(replacementCase));

        JCRSessionWrapper session = SiteAccess.openEditSession(normalizedLanguage);
        SiteAccess.requirePermission(session, validatedSiteKey);
        return new PreviewCall(validatedSiteKey, session, propertiesByNode, request);
    }

    // Helper methods

    /**
     * The label of a property in the language of the session, such as "Title" for jcr:title; its name when its
     * definition has no label, as core then answers the name with "_" for ":".
     */
    static String propertyLabel(JCRNodeWrapper node, String name) {
        try {
            ExtendedPropertyDefinition definition = node.getApplicablePropertyDefinition(name);
            Locale locale = node.getSession().getLocale();
            if (definition != null && locale != null) {
                String label = definition.getLabel(locale, node.getPrimaryNodeType());
                if (StringUtils.isNotBlank(label) && !label.equals(JCRContentUtils.replaceColon(name))) {
                    return label;
                }
            }
        } catch (RepositoryException e) {
            logger.debug("No definition for property {} of {}", name, node.getPath(), e);
        }
        return name;
    }

    /** Whether the property holds one value for every language: its definition is not internationalized. */
    static boolean isSharedByAllLanguages(JCRNodeWrapper node, String name) throws RepositoryException {
        ExtendedPropertyDefinition definition = node.getApplicablePropertyDefinition(name);
        return definition != null && !definition.isInternationalized();
    }

    /**
     * {@link #isSharedByAllLanguages(JCRNodeWrapper, String)} for a search row; with no readable definition, whether the
     * property is stored on the item rather than on a translation node.
     */
    private static boolean isSharedByAllLanguages(JCRNodeWrapper node, String name, boolean storedOnItem) {
        try {
            ExtendedPropertyDefinition definition = node.getApplicablePropertyDefinition(name);
            return definition != null ? !definition.isInternationalized() : storedOnItem;
        } catch (RepositoryException e) {
            logger.debug("No definition for property {} of {}", name, node.getPath(), e);
            return storedOnItem;
        }
    }

    /** One search: its arguments, the rows found so far, and the hits whose system name or title holds the term. */
    private static final class SearchRun {
        private final JCRSessionWrapper session;
        private final String term;
        private final TextReplacer.Mode mode;
        private final boolean wholeWord;
        private final GqlSearchFiltersInput filters;
        private final String language;
        private final String scopePath;
        private final int maxResults;
        private final List<GqlSearchResultNode> resultNodes = new ArrayList<>();
        private final Set<String> processedNodeIds = new HashSet<>();
        /** The items that a reference row may point to: the query never finds the items that refer to them. */
        private final Set<String> referenceTargets = new LinkedHashSet<>();
        /** Whether targets were left out at {@link #MAX_REFERENCE_TARGETS}, or hits of the site at {@link #MAX_TARGET_HITS}. */
        private boolean targetsLeftOver;
        private int scanned;
        private int toSkip;

        private SearchRun(JCRSessionWrapper session, String term, TextReplacer.Mode mode, boolean wholeWord, GqlSearchFiltersInput filters,
                          String language, String scopePath, int maxResults, int toSkip) {
            this.session = session;
            this.term = term;
            this.mode = mode;
            this.wholeWord = wholeWord;
            this.filters = filters;
            this.language = language;
            this.scopePath = scopePath;
            this.maxResults = maxResults;
            this.toSkip = toSkip;
        }

        private boolean hasRoom() {
            return resultNodes.size() < maxResults && scanned < MAX_SCAN_CANDIDATES;
        }

        /** Whether the path is below the scope, or at the path of the path filter, as the query keeps it. */
        private boolean inScope(String path) {
            return path.startsWith(scopePath + "/") || (filters != null && filters.getPath() != null && path.equals(scopePath));
        }
    }

    private static QueryResult execute(Query query, String siteKey, String term) throws RepositoryException {
        try {
            logger.debug("Executing search query: {}", query.getStatement());
            return query.execute();
        } catch (RepositoryException e) {
            logger.error("Search query failed for siteKey={} term='{}': {}", siteKey, term, e.getMessage(), e);
            throw e;
        }
    }

    /**
     * Reads every node of the search scope, the site or the path filter, and keeps the items that hold the term. One scan
     * per type of the filter loads no node of another type. Returns whether nodes were left over at the limit.
     */
    private boolean scanScope(SearchRun run, QueryManager qm, String scopePath, String siteKey) throws RepositoryException {
        List<String> scanTypes = run.filters != null && run.filters.getNodeTypes() != null
                ? run.filters.getNodeTypes() : Collections.singletonList("nt:base");
        for (String scanType : scanTypes) {
            Query scan = buildSearchQuery(qm, run.session.getValueFactory(), run.term, scopePath, run.filters, scanType, false);
            if (collectResults(run, execute(scan, siteKey, run.term).getNodes())) {
                return true;
            }
        }
        return false;
    }

    /** Turns query hits into result rows until the limit; returns whether hits were left over. */
    private boolean collectResults(SearchRun run, NodeIterator nodes) throws RepositoryException {
        while (nodes.hasNext() && run.hasRoom()) {
            Node node = nodes.nextNode();
            run.scanned++;
            JCRNodeWrapper searchableNode = resolveSearchableNode(run.session.getNodeByIdentifier(node.getIdentifier()));
            addReferenceTarget(run, searchableNode);
            addResult(run, searchableNode);
        }
        return nodes.hasNext() || run.scanned >= MAX_SCAN_CANDIDATES;
    }

    /**
     * Keeps, of the first {@link #MAX_TARGET_HITS} hits, the items whose system name or title holds the term, without
     * adding their rows and outside the scan budget of the search.
     */
    private void collectReferenceTargets(SearchRun run, NodeIterator nodes) throws RepositoryException {
        int read = 0;
        while (nodes.hasNext() && !run.targetsLeftOver) {
            if (read == MAX_TARGET_HITS) {
                run.targetsLeftOver = true;
                return;
            }
            Node node = nodes.nextNode();
            read++;
            addReferenceTarget(run, resolveSearchableNode(run.session.getNodeByIdentifier(node.getIdentifier())));
        }
    }

    private void addReferenceTarget(SearchRun run, JCRNodeWrapper item) throws RepositoryException {
        if (item == null || run.targetsLeftOver || run.referenceTargets.contains(item.getIdentifier()) || !nameOrTitleHolds(run, item)) {
            return;
        }
        if (run.referenceTargets.size() == MAX_REFERENCE_TARGETS) {
            run.targetsLeftOver = true;
        } else {
            run.referenceTargets.add(item.getIdentifier());
        }
    }

    /**
     * Adds the items of the scope that refer, by a reference or a weak reference, to a hit whose system name or
     * title holds the term: the index holds no text of a referenced item, so the query never finds them. The
     * targets are hits of the site, so a reference to an item of another site gives a row only when its item is a
     * hit. Each target counts in the scan budget. Returns whether targets or references were left over at the limit.
     */
    private boolean collectReferrers(SearchRun run) {
        for (String targetId : run.referenceTargets) {
            if (!run.hasRoom()) {
                return true;
            }
            run.scanned++;
            for (PropertyIterator references : referencesTo(run, targetId)) {
                while (references.hasNext()) {
                    Property reference = references.nextProperty();
                    if (!run.hasRoom()) {
                        return true;
                    }
                    run.scanned++;
                    addReferrer(run, targetId, reference);
                }
            }
        }
        return false;
    }

    /** The weak references and the references to the target, or none when the target cannot be read. */
    private static List<PropertyIterator> referencesTo(SearchRun run, String targetId) {
        try {
            JCRNodeWrapper target = run.session.getNodeByIdentifier(targetId);
            return Arrays.asList(target.getWeakReferences(), target.getReferences());
        } catch (RepositoryException e) {
            logger.warn("Cannot read the references to {}: {}", targetId, e.getMessage());
            return Collections.emptyList();
        }
    }

    /**
     * Adds the row of the item that holds the reference, when the item is in the scope. A link in a rich text, held
     * by a {@code jnt:referenceInField} child, belongs to its item and gives no row.
     */
    private void addReferrer(SearchRun run, String targetId, Property reference) {
        try {
            Node holder = reference.getParent();
            if (holder.isNodeType("jnt:referenceInField")) {
                return;
            }
            JCRNodeWrapper referrer = resolveSearchableNode(run.session.getNodeByIdentifier(holder.getIdentifier()));
            if (referrer != null && run.inScope(referrer.getPath())) {
                addResult(run, referrer);
            }
        } catch (RepositoryException e) {
            logger.warn("Cannot read an item that refers to {}: {}", targetId, e.getMessage());
        }
    }

    /** Adds the row of an item once, when it has a match; the first rows count for the offset instead. */
    private void addResult(SearchRun run, JCRNodeWrapper item) throws RepositoryException {
        if (item == null || run.processedNodeIds.contains(item.getIdentifier())) {
            return;
        }
        GqlSearchResultNode resultNode = createSearchResultNode(run, item);
        if (resultNode != null) {
            run.processedNodeIds.add(item.getIdentifier());
            if (run.toSkip > 0) {
                run.toSkip--;
                return;
            }
            run.resultNodes.add(resultNode);
        }
    }

    /** Whether the node is of one of the types, or the filter names no type. */
    private static boolean isOfType(JCRNodeWrapper node, List<String> nodeTypes) throws RepositoryException {
        if (nodeTypes == null || nodeTypes.isEmpty()) {
            return true;
        }
        for (String nodeType : nodeTypes) {
            if (node.isNodeType(nodeType)) {
                return true;
            }
        }
        return false;
    }

    // isNodeType throws on an unregistered namespace prefix, once per hit
    private static void requireRegisteredTypes(JCRSessionWrapper session, GqlSearchFiltersInput filters) throws RepositoryException {
        if (filters == null || filters.getNodeTypes() == null) {
            return;
        }
        NodeTypeManager nodeTypeManager = session.getWorkspace().getNodeTypeManager();
        for (String nodeType : filters.getNodeTypes()) {
            if (!nodeTypeManager.hasNodeType(nodeType)) {
                throw InputValidation.invalid("Unknown content type: " + nodeType);
            }
        }
    }

    /**
     * Whether the session reads a node at this path: false for a missing or unreadable node and for a malformed path;
     * any other failure is thrown. It reads the node, since {@code JCRSessionWrapper.nodeExists} answers false on any
     * failure.
     */
    private static boolean nodeExists(JCRSessionWrapper session, String path) throws RepositoryException {
        try {
            session.getNode(path);
            return true;
        } catch (PathNotFoundException | NamespaceException e) {
            return false;
        } catch (RepositoryException e) {
            // Jackrabbit wraps the NameException of a malformed path, itself a RepositoryException
            if (e.getCause() instanceof RepositoryException) {
                return false;
            }
            logger.warn("Cannot read the path filter {}: {}", path, e.getMessage(), e);
            throw e;
        }
    }

    /**
     * The query of the nodes of {@code selectorType} below {@code scopePath}, the site or the path filter. The path
     * filter also keeps the node at that path. The full-text query selects nt:base, and the type filter applies to
     * each result: an i18n match is a hit on the translation node, whose type is jnt:translation. The scan, with no
     * full text, may select the type of the filter: it finds the item itself, which reads its own translation.
     */
    private Query buildSearchQuery(QueryManager queryManager, ValueFactory valueFactory, String termToSearch, String scopePath,
                                   GqlSearchFiltersInput filters, String selectorType, boolean withFullText) throws RepositoryException {
        QueryObjectModelFactory qom = queryManager.getQOMFactory();
        Selector selector = qom.selector(selectorType, "s");

        Constraint constraint = qom.descendantNode("s", scopePath);
        if (filters != null && filters.getPath() != null) {
            constraint = qom.or(qom.sameNode("s", scopePath), constraint);
        }
        if (withFullText) {
            // Use QOM fullTextSearch with null property to search across all indexed properties.
            String fullTextExpression = buildFullTextSearchExpression(termToSearch);
            constraint = qom.and(constraint, qom.fullTextSearch("s", null, qom.literal(valueFactory.createValue(fullTextExpression))));
        }

        return qom.createQuery(selector, constraint, null, null);
    }

    /**
     * The full-text expression of the term: the term, the term without accents, and each of them with straight and with
     * typographic apostrophes, then each spelling that starts with a letter after an elided word ({@link #ELIDED_WORDS}),
     * as phrases joined with OR. The index finds "Durin’s" for "Durin's", not the other way.
     */
    static String buildFullTextSearchExpression(String rawTerm) {
        String normalized = rawTerm == null ? "" : rawTerm.trim();
        Map<String, String> variants = new LinkedHashMap<>();
        List<String> straightSpellings = new ArrayList<>();
        for (String spelling : new String[]{normalized, stripDiacritics(normalized)}) {
            String straight = foldApostrophes(spelling);
            straightSpellings.add(straight);
            for (String variant : new String[]{spelling, straight, straight.replace('\'', TYPOGRAPHIC_APOSTROPHE)}) {
                if (!variant.isEmpty()) {
                    variants.putIfAbsent(variant.toLowerCase(Locale.ROOT), variant);
                }
            }
        }
        for (String straight : straightSpellings) {
            if (!straight.isEmpty() && Character.isLetter(straight.codePointAt(0))) {
                for (String elided : ELIDED_WORDS) {
                    String variant = elided + "'" + straight;
                    variants.putIfAbsent(variant.toLowerCase(Locale.ROOT), variant);
                }
            }
        }
        StringJoiner expression = new StringJoiner(" OR ");
        for (String variant : variants.values()) {
            // A phrase, with its backslashes and quotes escaped for the query parser
            expression.add("\"" + variant.replace("\\", "\\\\").replace("\"", "\\\"") + "\"");
        }
        return expression.length() == 0 ? "\"\"" : expression.toString();
    }

    private GqlSearchResultNode createSearchResultNode(SearchRun run, JCRNodeWrapper node) {
        GqlSearchFiltersInput filters = run.filters;
        String language = run.language;
        try {
            if (node.getName() != null && node.getName().startsWith("j:translation_")) {
                return null;
            }

            if (filters != null && !isOfType(node, filters.getNodeTypes())) {
                return null;
            }

            if (!matchesDateFilters(node, filters, language)) {
                return null;
            }

            GqlSearchResultNode resultNode = new GqlSearchResultNode();
            resultNode.setUuid(node.getIdentifier());
            resultNode.setPath(node.getPath());
            resultNode.setName(node.getName());
            resultNode.setNodeType(node.getPrimaryNodeTypeName());
            resultNode.setNodeTypeLabel(node.getPrimaryNodeType().getLabel(node.getSession().getLocale()));

            JCRNodeWrapper translationNode = getTranslationNode(node, language);
            resultNode.setCreated(formatDate(resolveNodeDate(node, translationNode, "jcr:created")));
            resultNode.setLastModified(formatDate(lastModified(node, translationNode)));
            resultNode.setParentPath(node.getParent().getPath());
            resultNode.setParentContainerPath(findParentContainerPath(node));

            Map<String, GqlPropertyMatch> matches = new LinkedHashMap<>();
            if (translationNode != null) {
                collectMatchingProperties(run, translationNode, node, matches);
            }
            collectMatchingProperties(run, node, node, matches);
            if (isListed(run, SYSTEM_NAME_PROPERTY) && contains(run, node.getName())) {
                GqlPropertyMatch systemName = new GqlPropertyMatch(SYSTEM_NAME_PROPERTY, node.getName(),
                        propertyLabel(node, SYSTEM_NAME_PROPERTY), GqlNotReplaceableReason.SYSTEM_NAME);
                systemName.setSharedByAllLanguages(true);
                matches.put(SYSTEM_NAME_PROPERTY, systemName);
            }
            List<GqlPropertyMatch> matchingProperties = new ArrayList<>(matches.values());
            // The states and the display name cost more to read than the text: only for an item with a match, the
            // publication status last
            if (matchingProperties.isEmpty()) {
                return null;
            }
            GqlWorkInProgress workInProgress = WorkInProgressStatuses.read(node, language);
            if (!matches(workInProgress, filters != null ? filters.getWorkInProgress() : null)) {
                return null;
            }
            LockStatuses.Lock lock = LockStatuses.read(node);
            if (!matches(lock.status, filters != null ? filters.getLockStatuses() : null)) {
                return null;
            }
            GqlPublicationStatus publicationStatus = PublicationStatuses.read(node, language);
            if (!matches(publicationStatus, filters != null ? filters.getPublicationStatuses() : null)) {
                return null;
            }
            resultNode.setDisplayName(resolveDisplayName(node, language));
            resultNode.setPublicationStatus(publicationStatus);
            PublicationStatuses.Change change = PublicationStatuses.changeOf(publicationStatus, node, translationNode);
            resultNode.setPublicationStatusUser(change.user);
            resultNode.setPublicationStatusDate(formatDate(change.date));
            resultNode.setLockStatus(lock.status);
            resultNode.setLockKind(lock.kind);
            resultNode.setLockOwners(lock.owners);
            resultNode.setWorkInProgress(workInProgress);
            resultNode.setWorkInProgressLanguages(workInProgress == GqlWorkInProgress.LANGUAGE
                    ? WorkInProgressStatuses.languagesOf(node) : Collections.emptyList());
            markLocked(lock, matchingProperties);
            resultNode.setMatchingProperties(matchingProperties);
            return resultNode;

        } catch (RepositoryException e) {
            logger.error("Error creating search result node", e);
            return null;
        }
    }

    /**
     * Adds, once per property name, the properties of {@code sourceNode} that hold the term: a string property
     * whose value contains it, or a reference whose target's system name or title contains it.
     * A string match is replaceable when the property is a text field of {@code ownerNode} ({@link TextFields});
     * for a translation node, the owner is the translated node. A reference match never is. The values of a
     * multiple property that hold the term make one match, joined with a line break. With {@code EXACT_MATCH},
     * only the case of the term matches; accents and markup are ignored in both modes. A hidden property, such as
     * {@code j:fullpath}, is left out: an editor never sees it, and it would add a row to every item.
     */
    private void collectMatchingProperties(SearchRun run,
                                           JCRNodeWrapper sourceNode,
                                           JCRNodeWrapper ownerNode,
                                           Map<String, GqlPropertyMatch> matches) {
        try {
            PropertyIterator properties = sourceNode.getProperties();
            while (properties.hasNext()) {
                Property property = properties.nextProperty();
                String propName = property.getName();
                int type = property.getType();
                boolean reference = type == PropertyType.REFERENCE || type == PropertyType.WEAKREFERENCE;

                if (matches.containsKey(propName) || !isListed(run, propName)) {
                    continue;
                }
                if ((type != PropertyType.STRING && !reference) || isHidden(sourceNode, ownerNode, propName)) {
                    continue;
                }

                List<String> matchingValues = new ArrayList<>();
                for (Value value : property.isMultiple() ? property.getValues() : new Value[]{property.getValue()}) {
                    String shown = reference ? matchingTarget(run, propName, value) : matchingText(run, value);
                    if (shown != null) {
                        matchingValues.add(shown);
                    }
                }
                if (matchingValues.isEmpty()) {
                    continue;
                }
                String raw = String.join("\n", matchingValues);
                String label = propertyLabel(ownerNode, propName);
                GqlPropertyMatch match;
                if (reference) {
                    match = new GqlPropertyMatch(propName, raw, label, GqlNotReplaceableReason.REFERENCE);
                } else {
                    TextFields.Kind kind = TextFields.kindOf(ownerNode, propName);
                    match = new GqlPropertyMatch(propName, raw, label, notReplaceableReason(ownerNode, propName, raw, run, kind));
                    match.setInsideWord(match.isReplaceable() && !run.wholeWord && insideWord(raw, run.term, run.mode, kind));
                }
                match.setSharedByAllLanguages(isSharedByAllLanguages(ownerNode, propName, sourceNode == ownerNode));
                matches.put(propName, match);
            }
        } catch (RepositoryException e) {
            logger.debug("Unable to inspect matching properties on node {}", sourceNode, e);
        }
    }

    /**
     * Marks the replaceable matches of a locked item with its lock, the user's own lock included: the replacement
     * refuses the item. A lock that cannot be read counts as a lock.
     */
    private static void markLocked(LockStatuses.Lock lock, List<GqlPropertyMatch> matches) {
        if (lock.status == GqlLockStatus.NOT_LOCKED) {
            return;
        }
        GqlNotReplaceableReason reason = lock.status == GqlLockStatus.LOCKED_BY_ME
                ? GqlNotReplaceableReason.LOCKED_BY_ME : notReplaceableOf(lock.kind);
        for (GqlPropertyMatch match : matches) {
            if (match.isReplaceable()) {
                match.setReplaceable(false);
                match.setNotReplaceableReason(reason);
                match.setInsideWord(false);
            }
        }
    }

    private static GqlNotReplaceableReason notReplaceableOf(GqlLockKind kind) {
        if (kind == GqlLockKind.PUBLICATION_WORKFLOW) {
            return GqlNotReplaceableReason.PUBLICATION_WORKFLOW;
        }
        return kind == GqlLockKind.MARKED_FOR_DELETION ? GqlNotReplaceableReason.MARKED_FOR_DELETION : GqlNotReplaceableReason.LOCKED;
    }

    /** Whether the property filter of the search, if any, names the property. */
    private static boolean isListed(SearchRun run, String propertyName) {
        List<String> propertyFilter = run.filters != null ? run.filters.getProperties() : null;
        return propertyFilter == null || propertyFilter.contains(propertyName);
    }

    /** The string value when it contains the term, or {@code null}. */
    private String matchingText(SearchRun run, Value value) throws RepositoryException {
        String raw = value != null ? value.getString() : null;
        return contains(run, raw) ? raw : null;
    }

    /**
     * The title and path of the item a reference value points to, when the item is in a site and its system name
     * or title holds the term; {@code null} otherwise, as for a dangling weak reference or an item the user cannot read.
     */
    private String matchingTarget(SearchRun run, String propertyName, Value value) {
        String targetId = null;
        try {
            targetId = value.getString();
            JCRNodeWrapper target = run.session.getNodeByIdentifier(targetId);
            if (!target.getPath().startsWith("/sites/") || !nameOrTitleHolds(run, target)) {
                return null;
            }
            String title = titleOf(target, run.language);
            return title != null ? title + " (" + target.getPath() + ")" : target.getPath();
        } catch (ItemNotFoundException e) {
            return null;
        } catch (RepositoryException e) {
            logger.warn("Cannot read the target {} of the reference {}: {}", targetId, propertyName, e.getMessage());
            return null;
        }
    }

    /** Whether the system name of the item, or its title in the language of the search, holds the term. */
    private boolean nameOrTitleHolds(SearchRun run, JCRNodeWrapper node) {
        try {
            return contains(run, node.getName()) || contains(run, titleOf(node, run.language));
        } catch (RepositoryException e) {
            logger.warn("Cannot read the title of {}: {}", node.getPath(), e.getMessage());
            return false;
        }
    }

    /**
     * Whether the definition of the property, on the owner node or else on the node that holds it, is hidden. Jahia
     * answers a null definition when none applies.
     */
    private static boolean isHidden(JCRNodeWrapper sourceNode, JCRNodeWrapper ownerNode, String propertyName) {
        for (JCRNodeWrapper node : new JCRNodeWrapper[]{ownerNode, sourceNode}) {
            try {
                ExtendedPropertyDefinition definition = node.getApplicablePropertyDefinition(propertyName);
                if (definition != null) {
                    return definition.isHidden();
                }
            } catch (RepositoryException e) {
                logger.warn("Cannot read the definition of {} on {}: {}", propertyName, node.getPath(), e.getMessage());
            }
        }
        return false;
    }

    /**
     * Tells why the replacement the UI runs (in the case mode of the search, text only) would not change
     * the property of the item, or {@code null} when it would. Search also finds a term written with other accents or
     * apostrophes, or split by markup ("Caf&eacute;", "Durin’s", "Ac&lt;em&gt;me"); such a match is shown but is not
     * replaceable. Neither is a
     * rich text with a link whose target no longer exists, which a replacement would remove.
     */
    private GqlNotReplaceableReason notReplaceableReason(JCRNodeWrapper item, String propertyName, String value, SearchRun run,
                                                         TextFields.Kind kind) {
        GqlNotReplaceableReason textReason = notReplaceableReason(value, run.term, run.mode, run.wholeWord, kind);
        if (textReason != null) {
            return textReason;
        }
        try {
            return RichTextLinks.hasMissingTarget(item, propertyName) ? GqlNotReplaceableReason.MISSING_LINK_TARGET : null;
        } catch (RepositoryException e) {
            logger.warn("Cannot read the links of {} on {}: {}", propertyName, item.getPath(), e.getMessage());
            return GqlNotReplaceableReason.MISSING_LINK_TARGET;
        }
    }

    /** The reason that the text alone gives: not a text field, or no match that the replacement changes. */
    static GqlNotReplaceableReason notReplaceableReason(String value, String searchTerm, TextReplacer.Mode mode, boolean wholeWord,
                                                        TextFields.Kind kind) {
        if (kind == null) {
            return GqlNotReplaceableReason.NOT_A_TEXT_FIELD;
        }
        if (TextReplacer.count(value, searchTerm, "", mode, wholeWord, false, kind, new TextReplacer.RegexBudget()) == 0) {
            return GqlNotReplaceableReason.DIFFERENT_SPELLING;
        }
        return null;
    }

    /**
     * Whether an occurrence that a replacement ignoring whole words changes in the text field sits inside a longer
     * word, such as "dwarve" in "Dwarves".
     */
    static boolean insideWord(String value, String searchTerm, TextReplacer.Mode mode, TextFields.Kind kind) {
        if (kind == null) {
            return false;
        }
        TextReplacer.RegexBudget budget = new TextReplacer.RegexBudget();
        return TextReplacer.count(value, searchTerm, "", mode, false, false, kind, budget)
                > TextReplacer.count(value, searchTerm, "", mode, true, false, kind, budget);
    }

    /**
     * Whether the value contains the term of the search, with other accents, markup or apostrophes too; in any case
     * unless {@code EXACT_MATCH}; as a whole word when the search asks for whole words ({@link Words}).
     */
    private boolean contains(SearchRun run, String value) {
        if (value == null || run.term == null) {
            return false;
        }

        boolean ignoreCase = run.mode != TextReplacer.Mode.EXACT_MATCH;
        String valueCased = ignoreCase ? value.toLowerCase(Locale.ROOT) : value;
        String normalizedValue = normalizeTextForSearch(valueCased);
        String termCased = ignoreCase ? run.term.toLowerCase(Locale.ROOT) : run.term;
        String normalizedTerm = normalizeTextForSearch(termCased);

        return holds(valueCased, termCased, run.wholeWord)
                || holds(stripDiacritics(valueCased), stripDiacritics(termCased), run.wholeWord)
                || holds(normalizedValue, normalizedTerm, run.wholeWord)
                || holds(stripDiacritics(normalizedValue), stripDiacritics(normalizedTerm), run.wholeWord);
    }

    /** Whether the text holds the term, either apostrophe standing for the other. */
    private static boolean holds(String text, String term, boolean wholeWord) {
        return Words.contains(foldApostrophes(text), foldApostrophes(term), wholeWord);
    }

    /** The text with every typographic apostrophe written as a straight one. */
    static String foldApostrophes(String text) {
        return OTHER_APOSTROPHES.matcher(text).replaceAll("'");
    }

    private static String stripDiacritics(String value) {
        if (value == null) {
            return "";
        }
        return DIACRITICS_PATTERN.matcher(Normalizer.normalize(value, Normalizer.Form.NFD)).replaceAll("");
    }

    private String normalizeTextForSearch(String value) {
        if (value == null) {
            return "";
        }
        String unescaped = StringEscapeUtils.unescapeHtml(value);
        return withoutTags(unescaped).replaceAll("\\s+", " ").trim();
    }

    /** The text with each tag, from a {@code <} to the next {@code >} past at least one character, written as a space. */
    static String withoutTags(String value) {
        StringBuilder text = new StringBuilder(value.length());
        int copied = 0;
        int open = value.indexOf('<');
        while (open >= 0) {
            int close = value.indexOf('>', open + 1);
            if (close < 0) {
                break;
            }
            if (close > open + 1) {
                text.append(value, copied, open).append(' ');
                copied = close + 1;
            }
            open = value.indexOf('<', close + 1);
        }
        return text.append(value, copied, value.length()).toString();
    }

    /**
     * The item a hit belongs to: the item of a translation node, the item whose rich text holds a link
     * ({@code jnt:referenceInField}), else the hit itself.
     */
    private JCRNodeWrapper resolveSearchableNode(JCRNodeWrapper hitNode) throws RepositoryException {
        if (hitNode == null) {
            return null;
        }
        JCRNodeWrapper item = hitNode.isNodeType("jnt:referenceInField") ? hitNode.getParent() : hitNode;

        JCRNodeWrapper current = item;
        while (current != null) {
            String currentName = current.getName();
            if (currentName != null && currentName.startsWith("j:translation_")) {
                return current.getParent();
            }
            if ("/".equals(current.getPath()) || "/sites".equals(current.getPath())) {
                break;
            }
            current = current.getParent();
        }

        return item;
    }

    private String resolveDisplayName(JCRNodeWrapper node, String language) throws RepositoryException {
        String title = titleOf(node, language);
        if (title != null) {
            return title;
        }

        String displayableName = StringUtils.trimToNull(node.getDisplayableName());
        return displayableName != null ? displayableName : node.getName();
    }

    /** The title of the item in the language, else its own title, or {@code null}. */
    private String titleOf(JCRNodeWrapper node, String language) throws RepositoryException {
        String translatedTitle = getNodeTitle(getTranslationNode(node, language));
        return translatedTitle != null ? translatedTitle : getNodeTitle(node);
    }

    private String getNodeTitle(JCRNodeWrapper node) throws RepositoryException {
        if (node == null || !node.hasProperty("jcr:title")) {
            return null;
        }
        return StringUtils.trimToNull(node.getProperty("jcr:title").getString());
    }

    /** Whether the value is one of the values of a filter, or the filter names none. */
    private static <T> boolean matches(T value, List<T> filterValues) {
        return filterValues == null || (value != null && filterValues.contains(value));
    }

    private boolean matchesDateFilters(JCRNodeWrapper node,
                                       GqlSearchFiltersInput filters,
                                       String language) throws RepositoryException {
        if (filters == null) {
            return true;
        }

        Calendar createdAfter = parseDateFilter(filters.getCreatedAfter(), false);
        Calendar createdBefore = parseDateFilter(filters.getCreatedBefore(), true);
        Calendar modifiedAfter = parseDateFilter(filters.getModifiedAfter(), false);
        Calendar modifiedBefore = parseDateFilter(filters.getModifiedBefore(), true);

        if (createdAfter == null && createdBefore == null && modifiedAfter == null && modifiedBefore == null) {
            return true;
        }

        JCRNodeWrapper translationNode = getTranslationNode(node, language);
        Calendar created = resolveNodeDate(node, translationNode, "jcr:created");
        Calendar modified = lastModified(node, translationNode);

        if (createdAfter != null && (created == null || created.before(createdAfter))) {
            return false;
        }
        if (createdBefore != null && (created == null || created.after(createdBefore))) {
            return false;
        }
        if (modifiedAfter != null && (modified == null || modified.before(modifiedAfter))) {
            return false;
        }
        return modifiedBefore == null || (modified != null && !modified.after(modifiedBefore));
    }

    /**
     * The last modification of the item in the language of the search: the later of the item's own, such as a tag, and
     * its translation's, such as its text. jContent shows the same date.
     */
    private static Calendar lastModified(JCRNodeWrapper node, JCRNodeWrapper translationNode) throws RepositoryException {
        Calendar own = node.hasProperty(Constants.JCR_LASTMODIFIED) ? node.getProperty(Constants.JCR_LASTMODIFIED).getDate() : null;
        Calendar translated = translationNode != null && translationNode.hasProperty(Constants.JCR_LASTMODIFIED)
                ? translationNode.getProperty(Constants.JCR_LASTMODIFIED).getDate() : null;
        if (own == null || (translated != null && translated.after(own))) {
            return translated;
        }
        return own;
    }

    private Calendar resolveNodeDate(JCRNodeWrapper node,
                                     JCRNodeWrapper translationNode,
                                     String propertyName) throws RepositoryException {
        if (translationNode != null && translationNode.hasProperty(propertyName)) {
            return translationNode.getProperty(propertyName).getDate();
        }
        if (node != null && node.hasProperty(propertyName)) {
            return node.getProperty(propertyName).getDate();
        }
        return null;
    }

    private JCRNodeWrapper getTranslationNode(JCRNodeWrapper node, String language) throws RepositoryException {
        if (StringUtils.isBlank(language)) {
            return null;
        }
        String translationNodeName = "j:translation_" + language.replace('-', '_');
        if (node.hasNode(translationNodeName)) {
            return node.getNode(translationNodeName);
        }
        String languageOnly = language.split("[-_]")[0];
        if (StringUtils.isNotBlank(languageOnly)) {
            String fallbackTranslationNodeName = "j:translation_" + languageOnly;
            if (node.hasNode(fallbackTranslationNodeName)) {
                return node.getNode(fallbackTranslationNodeName);
            }
        }
        return null;
    }

    private String findParentContainerPath(JCRNodeWrapper node) throws RepositoryException {
        JCRNodeWrapper current = node.getParent();
        while (current != null) {
            if (current.isNodeType("jnt:page") || current.isNodeType("jnt:contentFolder")) {
                return current.getPath();
            }
            if ("/".equals(current.getPath()) || "/sites".equals(current.getPath())) {
                break;
            }
            current = current.getParent();
        }
        return node.getParent() != null ? node.getParent().getPath() : null;
    }

    private Calendar parseDateFilter(String dateFilter, boolean endOfDay) {
        if (StringUtils.isBlank(dateFilter)) {
            return null;
        }

        LocalDate localDate = parseToLocalDate(dateFilter.trim());
        if (localDate == null) {
            logger.warn("Invalid date filter format: {}", dateFilter);
            return null;
        }

        ZonedDateTime zonedDateTime = endOfDay ?
                localDate.atTime(23, 59, 59, 999_000_000).atZone(ZoneId.systemDefault()) :
                localDate.atStartOfDay(ZoneId.systemDefault());
        return GregorianCalendar.from(zonedDateTime);
    }

    private LocalDate parseToLocalDate(String rawValue) {
        if (StringUtils.isBlank(rawValue)) {
            return null;
        }

        List<DateTimeFormatter> dateOnlyFormats = Arrays.asList(
                DateTimeFormatter.ISO_LOCAL_DATE,
                DAY_MONTH_YEAR_SLASH_FORMAT,
                DAY_MONTH_YEAR_DASH_FORMAT,
                MONTH_DAY_YEAR_SLASH_FORMAT
        );

        for (DateTimeFormatter formatter : dateOnlyFormats) {
            try {
                return LocalDate.parse(rawValue, formatter);
            } catch (DateTimeParseException e) {
                // Try next parser
            }
        }

        try {
            return OffsetDateTime.parse(rawValue, DateTimeFormatter.ISO_OFFSET_DATE_TIME).toLocalDate();
        } catch (DateTimeParseException e) {
            // Try next parser
        }

        try {
            return ZonedDateTime.parse(rawValue, DateTimeFormatter.ISO_ZONED_DATE_TIME).toLocalDate();
        } catch (DateTimeParseException e) {
            // Try next parser
        }

        try {
            return Instant.parse(rawValue).atZone(ZoneId.systemDefault()).toLocalDate();
        } catch (DateTimeParseException e) {
            // Try next parser
        }

        try {
            return LocalDateTime.parse(rawValue, DateTimeFormatter.ISO_LOCAL_DATE_TIME).toLocalDate();
        } catch (DateTimeParseException e) {
            // Try next parser
        }

        try {
            Date parsedLegacyDate;
            synchronized (DATE_FILTER_FORMAT) {
                parsedLegacyDate = DATE_FILTER_FORMAT.parse(rawValue);
            }
            return parsedLegacyDate.toInstant().atZone(ZoneId.systemDefault()).toLocalDate();
        } catch (Exception e) {
            return null;
        }
    }

    /** The instant in ISO 8601, in UTC, such as {@code 2026-12-05T13:52:18Z}: the browser shows it in its own time zone. */
    static String formatDate(Calendar calendar) {
        if (calendar == null) {
            return null;
        }
        return calendar.toInstant().truncatedTo(ChronoUnit.SECONDS).toString();
    }
}
