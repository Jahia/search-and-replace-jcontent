package org.jahia.modules.searchandreplace.graphql;

import org.apache.commons.lang.StringUtils;
import org.jahia.modules.graphql.provider.dxm.BaseGqlClientException;
import org.jahia.modules.searchandreplace.graphql.model.GqlLockStatus;
import org.jahia.modules.searchandreplace.graphql.model.GqlPropertyRefInput;
import org.jahia.modules.searchandreplace.graphql.model.GqlPublicationStatus;
import org.jahia.modules.searchandreplace.graphql.model.GqlSearchFiltersInput;
import org.jahia.modules.searchandreplace.graphql.model.GqlSearchMode;
import org.jahia.modules.searchandreplace.graphql.model.GqlWorkInProgress;
import org.jahia.modules.searchandreplace.service.TextReplacer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Validates and normalises the arguments of the search and replace fields. The site key, the language,
 * the node types and the property names go through an allow-list here. The path filter has no allow-list:
 * it must start with the path of the site, and no segment may be empty, "." or "..". Stateless and thread-safe.
 */
final class InputValidation {

    private static final Logger logger = LoggerFactory.getLogger(InputValidation.class);

    private static final int MAX_SEARCH_TERM_LENGTH = 512;
    private static final int MAX_FILTER_PROPERTIES = 500;
    private static final int MAX_PATH_LENGTH = 2048;
    private static final int MAX_FILTER_NODE_TYPES = 100;
    private static final Pattern SITE_KEY_PATTERN = Pattern.compile("^[A-Za-z0-9_-]+$");
    private static final Pattern LANGUAGE_PATTERN = Pattern.compile("^[A-Za-z]{2,8}([_-][A-Za-z0-9]{2,8})*$");
    static final Pattern NODE_TYPE_PATTERN = Pattern.compile("^[A-Za-z][A-Za-z0-9:_-]*$");
    private static final Pattern PROPERTY_NAME_PATTERN = Pattern.compile("^[A-Za-z][A-Za-z0-9:_-]*$");

    private InputValidation() {
    }

    /**
     * A refused argument, reported to the caller with its message. GraphQL replaces the message of any
     * other runtime exception with "Internal Server Error(s) while executing query". No error type, so
     * the bundle does not import graphql-java.
     */
    static BaseGqlClientException invalid(String message) {
        return new BaseGqlClientException(message, null, Collections.emptyMap());
    }

    static final int DEFAULT_LIMIT = 200;
    static final int MAX_LIMIT = 1000;
    static final int MAX_OFFSET = 10_000;
    static final int MAX_NODES_PER_REPLACE = 200;
    static final int MAX_PROPERTIES_PER_REPLACE = 2000;

    static int resolveLimit(Integer limit) {
        if (limit == null || limit <= 0) {
            return DEFAULT_LIMIT;
        }
        return Math.min(limit, MAX_LIMIT);
    }

    /** The rows a search skips: 0 when the offset is missing or not positive, at most {@value #MAX_OFFSET}. */
    static int resolveOffset(Integer offset) {
        if (offset == null || offset <= 0) {
            return 0;
        }
        if (offset > MAX_OFFSET) {
            throw invalid("The offset is at most " + MAX_OFFSET);
        }
        return offset;
    }

    static String normalizeSearchTerm(String rawTerm) {
        String trimmed = StringUtils.trimToEmpty(rawTerm);
        if (trimmed.length() > MAX_SEARCH_TERM_LENGTH) {
            throw invalid("Search term is too long. Maximum length is " + MAX_SEARCH_TERM_LENGTH);
        }
        return trimmed;
    }

    static String validateSiteKey(String siteKey) {
        String trimmed = StringUtils.trimToNull(siteKey);
        if (trimmed == null || !SITE_KEY_PATTERN.matcher(trimmed).matches()) {
            throw invalid("Invalid site key");
        }
        return trimmed;
    }

    static String normalizeLanguage(String language) {
        String normalized = StringUtils.trimToEmpty(language).replace('-', '_');
        if (StringUtils.isBlank(normalized)) {
            return "en";
        }
        if (!LANGUAGE_PATTERN.matcher(normalized).matches()) {
            throw invalid("Invalid language");
        }
        return normalized;
    }

    static GqlSearchFiltersInput sanitizeFilters(GqlSearchFiltersInput filters) {
        if (filters == null) {
            return null;
        }

        List<String> nodeTypes = sanitizeNodeTypes(filters.getNodeType(), filters.getNodeTypes());
        String createdBefore = StringUtils.trimToNull(filters.getCreatedBefore());
        String createdAfter = StringUtils.trimToNull(filters.getCreatedAfter());
        String modifiedBefore = StringUtils.trimToNull(filters.getModifiedBefore());
        String modifiedAfter = StringUtils.trimToNull(filters.getModifiedAfter());
        List<String> properties = sanitizePropertyNames(filters.getProperties());
        String path = normalizePath(filters.getPath());
        List<GqlPublicationStatus> publicationStatuses = sanitizeValues(filters.getPublicationStatuses());
        List<GqlLockStatus> lockStatuses = sanitizeValues(filters.getLockStatuses());
        List<GqlWorkInProgress> workInProgress = sanitizeValues(filters.getWorkInProgress());

        if (nodeTypes == null && createdBefore == null && createdAfter == null && modifiedBefore == null
                && modifiedAfter == null && properties == null && path == null && publicationStatuses == null
                && lockStatuses == null && workInProgress == null) {
            return null;
        }

        return new GqlSearchFiltersInput(null, nodeTypes, createdBefore, createdAfter, modifiedBefore, modifiedAfter, properties, path,
                publicationStatuses, lockStatuses, workInProgress);
    }

    /** Each value of a filter once, in its order, or null when there is none. */
    private static <T> List<T> sanitizeValues(List<T> values) {
        if (values == null) {
            return null;
        }
        List<T> sanitized = new ArrayList<>();
        for (T value : values) {
            if (value != null && !sanitized.contains(value)) {
                sanitized.add(value);
            }
        }
        return sanitized.isEmpty() ? null : sanitized;
    }

    /** The types of nodeType and nodeTypes in one list, or null when there is none. */
    private static List<String> sanitizeNodeTypes(String nodeType, List<String> nodeTypes) {
        List<String> candidates = new ArrayList<>();
        candidates.add(nodeType);
        if (nodeTypes != null) {
            candidates.addAll(nodeTypes);
        }
        List<String> sanitized = new ArrayList<>();
        for (String candidate : candidates) {
            String trimmed = StringUtils.trimToNull(candidate);
            if (trimmed == null || sanitized.contains(trimmed)) {
                continue;
            }
            if (!NODE_TYPE_PATTERN.matcher(trimmed).matches()) {
                throw invalid("Invalid nodeType filter");
            }
            if (sanitized.size() >= MAX_FILTER_NODE_TYPES) {
                throw invalid("At most " + MAX_FILTER_NODE_TYPES + " node types per filter");
            }
            sanitized.add(trimmed);
        }
        return sanitized.isEmpty() ? null : sanitized;
    }

    private static String normalizePath(String path) {
        String trimmed = StringUtils.trimToNull(path);
        if (trimmed == null) {
            return null;
        }
        if (trimmed.length() > MAX_PATH_LENGTH) {
            throw invalid("The path filter is too long. Maximum length is " + MAX_PATH_LENGTH);
        }
        String normalized = StringUtils.stripEnd(trimmed, "/");
        return normalized.isEmpty() ? "/" : normalized;
    }

    /**
     * The path that bounds a search: the site, or the path of the path filter. That path must be the
     * site or below it, with no empty, "." or ".." segment.
     */
    static String resolveSearchScope(GqlSearchFiltersInput filters, String siteKey) {
        String sitePath = "/sites/" + siteKey;
        String path = filters == null ? null : filters.getPath();
        if (path == null) {
            return sitePath;
        }
        if (!path.equals(sitePath) && !path.startsWith(sitePath + "/")) {
            throw invalid("The path filter must be in the site " + siteKey);
        }
        for (String segment : path.substring(1).split("/", -1)) {
            if (segment.isEmpty() || ".".equals(segment) || "..".equals(segment)) {
                throw invalid("Invalid path filter");
            }
        }
        return path;
    }

    static List<String> sanitizePropertyNames(List<String> propertyNames) {
        if (propertyNames == null || propertyNames.isEmpty()) {
            return null;
        }

        List<String> sanitized = new ArrayList<>();
        for (String propertyName : propertyNames) {
            String trimmed = StringUtils.trimToNull(propertyName);
            if (trimmed == null) {
                continue;
            }
            if (!PROPERTY_NAME_PATTERN.matcher(trimmed).matches()) {
                logger.debug("Ignoring unsupported property filter '{}'", trimmed);
                continue;
            }
            sanitized.add(trimmed);
            if (sanitized.size() >= MAX_FILTER_PROPERTIES) {
                break;
            }
        }

        return sanitized.isEmpty() ? null : sanitized;
    }

    /**
     * Groups the properties of a preview or a replacement by content item, in the order of the list,
     * each name once. Refuses a missing identifier, an invalid name, more than
     * {@value #MAX_NODES_PER_REPLACE} items or more than {@value #MAX_PROPERTIES_PER_REPLACE} properties.
     *
     * @return the property names of each item, by item identifier
     */
    static Map<String, Set<String>> groupProperties(List<GqlPropertyRefInput> properties) {
        Map<String, Set<String>> byNode = new LinkedHashMap<>();
        if (properties == null) {
            return byNode;
        }
        if (properties.size() > MAX_PROPERTIES_PER_REPLACE) {
            throw invalid("At most " + MAX_PROPERTIES_PER_REPLACE + " properties per call");
        }
        for (GqlPropertyRefInput property : properties) {
            String nodeUuid = property == null ? null : StringUtils.trimToNull(property.getNodeUuid());
            String name = property == null ? null : StringUtils.trimToNull(property.getName());
            if (nodeUuid == null) {
                throw invalid("Each property needs the nodeUuid of its item");
            }
            if (name == null || !PROPERTY_NAME_PATTERN.matcher(name).matches()) {
                throw invalid("Invalid property name");
            }
            byNode.computeIfAbsent(nodeUuid, uuid -> new LinkedHashSet<>()).add(name);
        }
        if (byNode.size() > MAX_NODES_PER_REPLACE) {
            throw invalid("At most " + MAX_NODES_PER_REPLACE + " nodes per call");
        }
        return byNode;
    }

    static TextReplacer.Mode toMode(GqlSearchMode searchMode, String term) {
        GqlSearchMode effective = searchMode == null ? GqlSearchMode.CASE_INSENSITIVE : searchMode;
        if (effective == GqlSearchMode.REGEX) {
            try {
                Pattern.compile(term);
            } catch (Exception e) {
                throw invalid("Invalid regular expression: " + e.getMessage());
            }
        }
        return TextReplacer.Mode.valueOf(effective.name());
    }
}
