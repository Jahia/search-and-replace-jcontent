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

export const sanitizePreviewHtml = (html: string | null | undefined) => DOMPurify.sanitize(html || '', PREVIEW_HTML_CONFIG);

const fold = (value: string, matchCase: boolean) => (matchCase ? value : value.toLowerCase());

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

const BLOCK_TAGS = 'p, div, br, li, h1, h2, h3, h4, h5, h6, blockquote, pre, td, th, tr';

export const htmlToText = (html: string | null | undefined) => {
    if (!html || typeof window === 'undefined') {
        return '';
    }

    const doc = new window.DOMParser().parseFromString(sanitizePreviewHtml(html), 'text/html');
    doc.body.querySelectorAll(BLOCK_TAGS).forEach(element => element.after(' '));

    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
};

const EXCERPT_LEAD = 30;
const EXCERPT_LENGTH = 160;

export const excerptAround = (text: string, term: string | null | undefined, matchCase = false) => {
    const value = text.replace(/\s+/g, ' ').trim();
    const index = term ? fold(value, matchCase).indexOf(fold(term.trim(), matchCase)) : -1;
    const start = index > EXCERPT_LEAD ? index - EXCERPT_LEAD : 0;
    const end = start + EXCERPT_LENGTH;

    return `${start > 0 ? '…' : ''}${value.slice(start, end)}${end < value.length ? '…' : ''}`;
};

export const renderHighlightedText = (text: string | null | undefined, term: string | null | undefined, highlightClassName: string, matchCase = false) => {
    if (!text || !term) {
        return text;
    }

    const regex = new RegExp(`(${escapeRegExp(term)})`, matchCase ? 'g' : 'gi');
    // A split on a capturing group puts each match at an odd index
    const parts = text.split(regex);

    return (
        <span>
            {/* eslint-disable react/no-array-index-key */}
            {parts.map((part, index) => (index % 2 === 1 ?
                <mark key={index} className={highlightClassName}>{part}</mark> :
                <span key={index}>{part}</span>
            ))}
            {/* eslint-enable react/no-array-index-key */}
        </span>
    );
};
