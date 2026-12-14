import { JOB_LIMITS } from '@trackfill/shared';

import { normalizeWhitespace } from './text.ts';

/** Elements whose content is never text the user should see. */
const SKIPPED = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'SVG',
  'IFRAME',
  'OBJECT',
  'BUTTON',
  'SELECT',
  'INPUT',
  'TEXTAREA',
  'HEAD',
]);
/** Elements that start a new paragraph (a blank line). */
const PARAGRAPH = new Set([
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'UL',
  'OL',
  'TABLE',
  'BLOCKQUOTE',
  'PRE',
  'SECTION',
  'ARTICLE',
  'HEADER',
  'FOOTER',
  'DL',
]);
/** Elements that start a new line. */
const LINE = new Set(['DIV', 'TR', 'DT', 'DD', 'FIGCAPTION', 'LI', 'MAIN', 'ASIDE', 'NAV']);

type Part = string | { readonly breaks: number };

class TextBuilder {
  private readonly parts: Part[] = [];

  text(value: string): void {
    const collapsed = value.replace(/\s+/gu, ' ');
    if (collapsed !== '') this.parts.push(collapsed);
  }

  /** Requests at least `count` line breaks here (1 = new line, 2 = blank line). */
  break(count: number): void {
    const last = this.parts.at(-1);
    if (last !== undefined && typeof last !== 'string') {
      this.parts[this.parts.length - 1] = { breaks: Math.max(last.breaks, count) };
    } else {
      this.parts.push({ breaks: count });
    }
  }

  /** `<br>` adds a line each time, up to a blank line. */
  lineBreak(): void {
    const last = this.parts.at(-1);
    if (last !== undefined && typeof last !== 'string') {
      this.parts[this.parts.length - 1] = { breaks: Math.min(last.breaks + 1, 2) };
    } else {
      this.parts.push({ breaks: 1 });
    }
  }

  toString(): string {
    return this.parts
      .map((part) => (typeof part === 'string' ? part : '\n'.repeat(part.breaks)))
      .join('')
      .split('\n')
      .map((line) => line.replace(/ {2,}/gu, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/gu, '\n\n')
      .trim();
  }
}

function breaksFor(tag: string): number {
  if (PARAGRAPH.has(tag)) return 2;
  return LINE.has(tag) ? 1 : 0;
}

function walkElement(element: Element, out: TextBuilder): void {
  const tag = element.tagName.toUpperCase();
  if (SKIPPED.has(tag)) return;
  if (tag === 'BR') {
    out.lineBreak();
    return;
  }
  const breaks = breaksFor(tag);
  if (breaks > 0) out.break(breaks);
  if (tag === 'LI') out.text('• ');
  if (tag === 'TD' || tag === 'TH') out.text(' ');
  for (const child of element.childNodes) walk(child, out);
  if (breaks > 0) out.break(breaks);
}

function walk(node: Node, out: TextBuilder): void {
  if (node.nodeType === node.TEXT_NODE) out.text(node.textContent ?? '');
  else if (node.nodeType === node.ELEMENT_NODE) walkElement(node as Element, out);
}

/** Cuts text to `max` characters, at a word boundary when one is near. */
export function clampText(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${space > 0 && space > max - 50 ? cut.slice(0, space) : cut}…`;
}

/** Plain text of an element, keeping paragraphs and bullets as line breaks (ADR 0012). */
export function elementToText(element: Element, max: number = JOB_LIMITS.description): string {
  const out = new TextBuilder();
  walk(element, out);
  return clampText(out.toString(), max);
}

/**
 * Converts an HTML fragment (a JSON-LD description, say) to plain text. The fragment is parsed
 * into an inert document that has no browsing context, so nothing in it runs or loads.
 */
export function htmlToText(
  html: string,
  owner: Document,
  max: number = JOB_LIMITS.description,
): string {
  const inert = owner.implementation.createHTMLDocument('');
  // Descriptions are sometimes HTML-escaped twice (`&lt;p&gt;`); unescape once if so.
  inert.body.innerHTML = html;
  if (inert.body.children.length === 0 && /<[a-z][^>]*>/iu.test(inert.body.textContent)) {
    inert.body.innerHTML = inert.body.textContent;
  }
  return elementToText(inert.body, max);
}

/** Single-line text for short fields (title, company), clamped to the field's limit. */
export function shortText(value: string | null | undefined, max: number): string | undefined {
  if (value === null || value === undefined) return undefined;
  const text = clampText(normalizeWhitespace(value), max);
  return text === '' ? undefined : text;
}
