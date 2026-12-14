/** Parses an HTML string into a Document for tests (jsdom provides DOMParser). */
export function htmlDocument(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

/** A page whose only content is the given JSON-LD object. */
export function jsonLdPage(data: unknown, body = ''): Document {
  return htmlDocument(
    `<html><head><script type="application/ld+json">${JSON.stringify(data)}</script></head><body>${body}</body></html>`,
  );
}
