/**
 * Normalizes text read from a page (labels, titles) before matching:
 * Unicode NFKC, non-breaking spaces to spaces, runs of whitespace collapsed, trimmed.
 */
export function normalizeWhitespace(text: string): string {
  return text.normalize('NFKC').replace(/\s+/gu, ' ').trim();
}
