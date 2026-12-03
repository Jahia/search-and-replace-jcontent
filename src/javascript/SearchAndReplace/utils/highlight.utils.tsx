import DOMPurify from 'dompurify';

export const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const isHtmlContent = (value: unknown): value is string => {
    if (!value || typeof value !== 'string') {
        return false;
    }

    return /<\/?[a-z][\s\S]*>/i.test(value);
};

/**
 * Allowlist for HTML that comes from the repository (an editor's rich text) and is shown in the panel:
 * formatting tags only, no attribute except the class of the highlight, so no link, image, style, form
 * or URL of any scheme survives. Links show as text.
 */
export const PREVIEW_HTML_CONFIG = {
    ALLOWED_TAGS: [
        'p',
        'br',
        'strong',
        'b',
        'em',
        'i',
        'u',
        's',
        'sub',
        'sup',
        'span',
        'div',
        'a',
        'ul',
        'ol',
        'li',
        'blockquote',
        'code',
        'pre',
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'h6',
        'table',
        'thead',
        'tbody',
        'tr',
        'th',
        'td',
        'mark'
    ],
    ALLOWED_ATTR: ['class'],
    ALLOW_DATA_ATTR: false
};

/** Sanitizes HTML with the allowlist above; call it on what reaches dangerouslySetInnerHTML. */
export const sanitizePreviewHtml = (html: string | null | undefined) => DOMPurify.sanitize(html || '', PREVIEW_HTML_CONFIG);

// Folds the case of a text unless the search kept it
const fold = (value: string, matchCase: boolean) => (matchCase ? value : value.toLowerCase());

/**
 * Sanitizes rich text with the allowlist, then wraps each occurrence of the term in its text nodes
 * in a mark element, ignoring case unless matchCase is set. The caller sanitizes the result again
 * where it renders it.
 */
export const sanitizeAndHighlightHtml = (rawHtml: string | null | undefined, term: string | null | undefined, highlightClassName: string, matchCase = false) => {
    if (!rawHtml || typeof window === 'undefined') {
        return '';
    }

    const parser = new window.DOMParser();
    const doc = parser.parseFromString(sanitizePreviewHtml(rawHtml), 'text/html');

    const normalizedTerm = (term || '').trim();
    if (!normalizedTerm) {
        return doc.body.innerHTML;
    }

    const foldedTerm = fold(normalizedTerm, matchCase);
    const textNodes: Text[] = [];
    const walker = doc.createTreeWalker(doc.body, window.NodeFilter.SHOW_TEXT);

    let currentNode = walker.nextNode();
    while (currentNode) {
        textNodes.push(currentNode as Text);
        currentNode = walker.nextNode();
    }

    textNodes.forEach(textNode => {
        const textContent = textNode.nodeValue || '';
        const foldedText = fold(textContent, matchCase);
        if (!foldedText.includes(foldedTerm)) {
            return;
        }

        const fragment = doc.createDocumentFragment();
        let cursor = 0;
        let matchIndex = foldedText.indexOf(foldedTerm, cursor);

        while (matchIndex !== -1) {
            if (matchIndex > cursor) {
                fragment.appendChild(doc.createTextNode(textContent.slice(cursor, matchIndex)));
            }

            const matchedText = textContent.slice(matchIndex, matchIndex + normalizedTerm.length);
            const markElement = doc.createElement('mark');
            markElement.className = highlightClassName;
            markElement.textContent = matchedText;
            fragment.appendChild(markElement);

            cursor = matchIndex + normalizedTerm.length;
            matchIndex = foldedText.indexOf(foldedTerm, cursor);
        }

        if (cursor < textContent.length) {
            fragment.appendChild(doc.createTextNode(textContent.slice(cursor)));
        }

        if (textNode.parentNode) {
            textNode.parentNode.replaceChild(fragment, textNode);
        }
    });

    return doc.body.innerHTML;
};

// Tags after which a rich text breaks its line: their text is joined with a space
const BLOCK_TAGS = 'p, div, br, li, h1, h2, h3, h4, h5, h6, blockquote, pre, td, th, tr';

/** The text of rich text, on one line: sanitized with the allowlist, parsed inert, tags dropped. */
export const htmlToText = (html: string | null | undefined) => {
    if (!html || typeof window === 'undefined') {
        return '';
    }

    const doc = new window.DOMParser().parseFromString(sanitizePreviewHtml(html), 'text/html');
    doc.body.querySelectorAll(BLOCK_TAGS).forEach(element => element.after(' '));

    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
};

// Characters kept before the first match, and the most an excerpt shows
const EXCERPT_LEAD = 30;
const EXCERPT_LENGTH = 160;

/**
 * The part of a text a one-line cell shows: from a little before the first match of the term, cut
 * at EXCERPT_LENGTH. Example: "…the editor of the Jahia site" for "Jahia" in a long text.
 */
export const excerptAround = (text: string, term: string | null | undefined, matchCase = false) => {
    const value = text.replace(/\s+/g, ' ').trim();
    const index = term ? fold(value, matchCase).indexOf(fold(term.trim(), matchCase)) : -1;
    const start = index > EXCERPT_LEAD ? index - EXCERPT_LEAD : 0;
    const end = start + EXCERPT_LENGTH;

    return `${start > 0 ? '…' : ''}${value.slice(start, end)}${end < value.length ? '…' : ''}`;
};

export const renderHighlightedText = (text: string | null | undefined, term: string | null | undefined, highlightClassName: string, keyPrefix = 'highlight', matchCase = false) => {
    if (!text || !term) {
        return text;
    }

    const regex = new RegExp(`(${escapeRegExp(term)})`, matchCase ? 'g' : 'gi');
    const parts = text.split(regex);

    return (
        <span>
            {/* eslint-disable react/no-array-index-key */}
            {parts.map((part, index) =>
                fold(part, matchCase) === fold(term, matchCase) ?
                    <mark key={`${keyPrefix}-${index}`} className={highlightClassName}>{part}</mark> :
                    <span key={`text-${keyPrefix}-${index}`}>{part}</span>
            )}
            {/* eslint-enable react/no-array-index-key */}
        </span>
    );
};
