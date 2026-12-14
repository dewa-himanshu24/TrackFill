/**
 * Normalizes text read from a page (labels, titles) before matching:
 * Unicode NFKC, non-breaking spaces to spaces, runs of whitespace collapsed, trimmed.
 */
export function normalizeWhitespace(text: string): string {
  return text.normalize('NFKC').replace(/\s+/gu, ' ').trim();
}

/** Values boards show when they have none: "Not disclosed", "-", "N/A". */
const PLACEHOLDER = /^(?:-+|n\/?a|nil|none|not (?:disclosed|mentioned|specified))$/iu;

/** The value, unless it is a placeholder for "none". */
export function unlessPlaceholder(value: string | undefined): string | undefined {
  return value === undefined || PLACEHOLDER.test(value.trim()) ? undefined : value;
}
