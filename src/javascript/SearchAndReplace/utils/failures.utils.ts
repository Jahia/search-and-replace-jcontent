import type {TFunction} from 'i18next';
import type {FailureReason, ReplaceError} from '../SearchAndReplace.types.ts';

const FAILURE_KEYS: Record<Exclude<FailureReason, 'OTHER'>, string> = {
    PUBLICATION_WORKFLOW: 'label.failure.publicationWorkflow',
    MARKED_FOR_DELETION: 'label.failure.markedForDeletion',
    LOCKED: 'label.failure.locked',
    LOCKED_BY_ME: 'label.failure.lockedByMe',
    VALUE_TOO_LONG: 'label.failure.valueTooLong',
    MISSING_LINK_TARGET: 'label.failure.missingLinkTarget',
    LINK_CHANGED: 'label.failure.linkChanged',
    REGEX_TIMEOUT: 'label.failure.regexTimeout',
    NOT_FOUND: 'label.failure.notFound',
    ACCESS_DENIED: 'label.failure.accessDenied'
};

/**
 * The message of a failed item in the language of the UI, naming the property at fault, such as "Text (text)".
 * A reason the UI does not know keeps the message of the server.
 */
export const failureMessage = (t: TFunction, language: string, failure: ReplaceError): string => {
    const key = failure.reason && failure.reason !== 'OTHER' ? FAILURE_KEYS[failure.reason] : undefined;
    if (!key) {
        return failure.message;
    }

    const name = failure.property || '';
    const property = failure.propertyLabel && failure.propertyLabel !== name ? `${failure.propertyLabel} (${name})` : name;
    const maxLength = failure.maxLength === null || failure.maxLength === undefined ? '' : new Intl.NumberFormat(language).format(failure.maxLength);
    return t(key, {property, maxLength});
};
