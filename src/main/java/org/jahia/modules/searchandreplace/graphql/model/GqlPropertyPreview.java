package org.jahia.modules.searchandreplace.graphql.model;

import graphql.annotations.annotationTypes.GraphQLDescription;
import graphql.annotations.annotationTypes.GraphQLField;
import graphql.annotations.annotationTypes.GraphQLName;
import java.util.ArrayList;
import java.util.List;

/**
 * GraphQL type for property preview
 */
@GraphQLName("SearchAndReplacePropertyPreview")
public class GqlPropertyPreview {

    private String name;
    private String currentValue;
    private String newValue;
    private String label;
    private int occurrences;
    private boolean sharedByAllLanguages;
    private List<GqlTextRange> written = new ArrayList<>();

    public GqlPropertyPreview() {
    }

    public GqlPropertyPreview(String name, String currentValue, String newValue, String label, int occurrences,
                              boolean sharedByAllLanguages) {
        this.name = name;
        this.currentValue = currentValue;
        this.newValue = newValue;
        this.label = label;
        this.occurrences = occurrences;
        this.sharedByAllLanguages = sharedByAllLanguages;
    }

    @GraphQLField
    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    @GraphQLField
    public String getCurrentValue() {
        return currentValue;
    }

    public void setCurrentValue(String currentValue) {
        this.currentValue = currentValue;
    }

    @GraphQLField
    public String getNewValue() {
        return newValue;
    }

    public void setNewValue(String newValue) {
        this.newValue = newValue;
    }

    @GraphQLField
    public String getLabel() {
        return label;
    }

    public void setLabel(String label) {
        this.label = label;
    }

    @GraphQLField
    @GraphQLDescription("The occurrences of the term that the replacement replaces in the property, in all its values; "
            + "in rich text, those in the text between tags only")
    public int getOccurrences() {
        return occurrences;
    }

    public void setOccurrences(int occurrences) {
        this.occurrences = occurrences;
    }

    @GraphQLField
    @GraphQLDescription("True when the property is not translated: it holds one value for every language of the item, "
            + "so the replacement changes it in every language")
    public boolean isSharedByAllLanguages() {
        return sharedByAllLanguages;
    }

    public void setSharedByAllLanguages(boolean sharedByAllLanguages) {
        this.sharedByAllLanguages = sharedByAllLanguages;
    }

    @GraphQLField
    @GraphQLDescription("The parts of newValue that the replacement writes, one for each occurrence that it changes, in order. "
            + "Offsets count UTF-16 code units, as JavaScript string indexes do; the values of a multiple property are "
            + "joined with a line break")
    public List<GqlTextRange> getWritten() {
        return written;
    }

    public void setWritten(List<GqlTextRange> written) {
        this.written = written;
    }
}
