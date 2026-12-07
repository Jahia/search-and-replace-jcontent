package org.jahia.modules.searchandreplace.graphql.model;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLField;
import graphql.annotations.annotationTypes.GraphQLName;

/**
 * GraphQL type for a property match
 */
@GraphQLName("SearchAndReplacePropertyMatch")
public class GqlPropertyMatch {

    private String name;
    private String value;
    private String label;
    private boolean replaceable;
    private GqlNotReplaceableReason notReplaceableReason;
    private boolean insideWord;
    private boolean sharedByAllLanguages;

    public GqlPropertyMatch() {
    }

    public GqlPropertyMatch(String name, String value, String label, boolean replaceable) {
        this.name = name;
        this.value = value;
        this.label = label;
        this.replaceable = replaceable;
    }

    /**
     * A match, replaceable when {@code notReplaceableReason} is {@code null}.
     */
    public GqlPropertyMatch(String name, String value, String label, GqlNotReplaceableReason notReplaceableReason) {
        this(name, value, label, notReplaceableReason == null);
        this.notReplaceableReason = notReplaceableReason;
    }

    @GraphQLField
    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    @GraphQLField
    @GraphQLDescription("The values of the property that hold the term, joined with a line break. For a reference, the "
            + "title and path of each item it points to whose system name or title holds the term, such as "
            + "\"Agence Lyon (/sites/digitall/offices/agence-lyon)\", or the path alone when the item has no title")
    public String getValue() {
        return value;
    }

    public void setValue(String value) {
        this.value = value;
    }

    @GraphQLField
    @GraphQLDescription("The label of the property in the language of the search, such as Title for jcr:title, or its "
            + "name when its definition has no label")
    public String getLabel() {
        return label;
    }

    public void setLabel(String label) {
        this.label = label;
    }

    @GraphQLField
    public boolean isReplaceable() {
        return replaceable;
    }

    public void setReplaceable(boolean replaceable) {
        this.replaceable = replaceable;
    }

    @GraphQLField
    @GraphQLDescription("Why the replacement does not change this property, or null when it does")
    public GqlNotReplaceableReason getNotReplaceableReason() {
        return notReplaceableReason;
    }

    public void setNotReplaceableReason(GqlNotReplaceableReason notReplaceableReason) {
        this.notReplaceableReason = notReplaceableReason;
    }

    @GraphQLField
    @GraphQLDescription("Whether the replacement changes an occurrence of the term inside a longer word, such as \"dwarve\" "
            + "in \"Dwarves\". Always false for a match that is not replaceable, and with the wordMatch WHOLE_WORD")
    public boolean isInsideWord() {
        return insideWord;
    }

    public void setInsideWord(boolean insideWord) {
        this.insideWord = insideWord;
    }

    @GraphQLField
    @GraphQLDescription("True when the property is not translated: it holds one value for every language of the item, "
            + "so a replacement changes it in every language. True for the system name")
    public boolean isSharedByAllLanguages() {
        return sharedByAllLanguages;
    }

    public void setSharedByAllLanguages(boolean sharedByAllLanguages) {
        this.sharedByAllLanguages = sharedByAllLanguages;
    }
}
