import DOMPurify from 'dompurify';
import type {ReactNode} from 'react';
import type {SearchOptions, TextRange} from '../SearchAndReplace.types.ts';

export const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const isHtmlContent = (value: unknown): value is string => {
    if (!value || typeof value !== 'string') {
        return false;
    }

    const open = value.search(/<\/?[a-z]/i);
    return open >= 0 && value.includes('>', open);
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

const WORD_CHARACTER = '[\\p{L}\\p{M}\\p{N}_]';
const WORD_CHARACTER_ONLY = new RegExp(`^${WORD_CHARACTER}$`, 'u');

/**
 * The occurrences of the term, in any case unless matchCase. With the word match WHOLE_WORD, as the server matches whole
 * words: no letter, digit or underscore next to an occurrence, on a side where the term starts or ends with one.
 */
export const termPattern = (term: string, {matchCase, wordMatch}: Partial<SearchOptions> = {}) => {
    const wholeWord = wordMatch === 'WHOLE_WORD';
    const characters = [...term];
    const before = wholeWord && WORD_CHARACTER_ONLY.test(characters[0] || '') ? `(?<!${WORD_CHARACTER})` : '';
    const after = wholeWord && WORD_CHARACTER_ONLY.test(characters.at(-1) || '') ? `(?!${WORD_CHARACTER})` : '';
    return new RegExp(`${before}(${escapeRegExp(term)})${after}`, matchCase ? 'gu' : 'giu');
};

export const sanitizeAndHighlightHtml = (rawHtml: string | null | undefined, term: string | null | undefined, highlightClassName: string, options: Partial<SearchOptions> = {}) => {
    if (!rawHtml || typeof window === 'undefined') {
        return '';
    }

    const parser = new window.DOMParser();
    const doc = parser.parseFromString(sanitizePreviewHtml(rawHtml), 'text/html');

    const normalizedTerm = (term || '').trim();
    if (!normalizedTerm) {
        return doc.body.innerHTML;
    }

    const pattern = termPattern(normalizedTerm, options);
    const textNodes: Text[] = [];
    const walker = doc.createTreeWalker(doc.body, window.NodeFilter.SHOW_TEXT);

    let currentNode = walker.nextNode();
    while (currentNode) {
        textNodes.push(currentNode as Text);
        currentNode = walker.nextNode();
    }

    textNodes.forEach(textNode => {
        const textContent = textNode.nodeValue || '';
        const matches = [...textContent.matchAll(pattern)];
        if (matches.length === 0) {
            return;
        }

        const fragment = doc.createDocumentFragment();
        let cursor = 0;
        matches.forEach(match => {
            const matchIndex = match.index ?? 0;
            if (matchIndex > cursor) {
                fragment.appendChild(doc.createTextNode(textContent.slice(cursor, matchIndex)));
            }

            const markElement = doc.createElement('mark');
            markElement.className = highlightClassName;
            markElement.textContent = match[0];
            fragment.appendChild(markElement);

            cursor = matchIndex + match[0].length;
        });

        if (cursor < textContent.length) {
            fragment.appendChild(doc.createTextNode(textContent.slice(cursor)));
        }

        if (textNode.parentNode) {
            textNode.parentNode.replaceChild(fragment, textNode);
        }
    });

    return doc.body.innerHTML;
};

// The ranges that fit in a value of this length, in order, with no empty one and no overlap
const rangesWithin = (ranges: readonly TextRange[], length: number) => {
    const fitting: TextRange[] = [];
    [...ranges].sort((first, second) => first.start - second.start).forEach(range => {
        const previousEnd = fitting.at(-1)?.end ?? 0;
        if (range.start >= previousEnd && range.start < range.end && range.end <= length) {
            fitting.push(range);
        }
    });
    return fitting;
};

/**
 * The rich text with each range marked, then sanitized. The ranges count in the raw HTML and fall in its text, as the
 * server writes a replacement between tags only.
 */
export const sanitizeAndMarkHtml = (rawHtml: string | null | undefined, ranges: readonly TextRange[], highlightClassName: string) => {
    const html = rawHtml || '';
    const marked = rangesWithin(ranges, html.length).reduceRight((value, range) => (
        `${value.slice(0, range.start)}<mark class="${highlightClassName}">${value.slice(range.start, range.end)}</mark>${value.slice(range.end)}`
    ), html);
    return sanitizePreviewHtml(marked);
};

export const renderMarkedText = (text: string | null | undefined, ranges: readonly TextRange[], highlightClassName: string) => {
    if (!text) {
        return text;
    }

    const parts: ReactNode[] = [];
    let cursor = 0;
    rangesWithin(ranges, text.length).forEach(range => {
        parts.push(<span key={`text-${range.start}`}>{text.slice(cursor, range.start)}</span>);
        parts.push(<mark key={`mark-${range.start}`} className={highlightClassName}>{text.slice(range.start, range.end)}</mark>);
        cursor = range.end;
    });
    parts.push(<span key="text-end">{text.slice(cursor)}</span>);

    return <span>{parts}</span>;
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

export const excerptAround = (text: string, term: string | null | undefined, options: Partial<SearchOptions> = {}) => {
    const value = text.replace(/\s+/g, ' ').trim();
    const index = term?.trim() ? value.search(termPattern(term.trim(), options)) : -1;
    const start = index > EXCERPT_LEAD ? index - EXCERPT_LEAD : 0;
    const end = start + EXCERPT_LENGTH;

    return `${start > 0 ? '…' : ''}${value.slice(start, end)}${end < value.length ? '…' : ''}`;
};

export const renderHighlightedText = (text: string | null | undefined, term: string | null | undefined, highlightClassName: string, options: Partial<SearchOptions> = {}) => {
    if (!text || !term) {
        return text;
    }

    // A split on a capturing group puts each match at an odd index
    const parts = text.split(termPattern(term, options));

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
