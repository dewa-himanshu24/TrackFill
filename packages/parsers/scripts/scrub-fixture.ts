/**
 * Scrubs a hand-saved fixture page in place (docs/testing/fixtures.md):
 *
 *   node scripts/scrub-fixture.ts <file.html> --replace "Real Name=Test User" --replace ...
 *
 * Keeps the markup and JSON-LD the parsers read. Removes every other script, styles, SVG
 * drawings, iframes, comments, image sources and hidden-input values, which carry the signed-in
 * user's records, tracking ids and tokens. Then replaces each given string (any case, and its
 * URL-encoded form) with its fake. Check the result by eye: it can't find names it isn't given.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import { JSDOM } from 'jsdom';

const REMOVE = [
  'script:not([type="application/ld+json"])',
  'noscript',
  'style',
  'iframe',
  'template',
  'link:not([rel="canonical"])',
];
const STRIP_ATTRIBUTES = {
  img: ['src', 'srcset'],
  source: ['src', 'srcset'],
  'input[type="hidden"]': ['value'],
  // LinkedIn's render keys: UUIDs that the phone-number check mistakes for numbers.
  '[componentkey]': ['componentkey'],
};

function stripDocument(document: Document): void {
  for (const element of document.querySelectorAll(REMOVE.join(','))) element.remove();
  for (const svg of document.querySelectorAll('svg')) svg.replaceChildren();
  for (const [selector, attributes] of Object.entries(STRIP_ATTRIBUTES)) {
    for (const element of document.querySelectorAll(selector)) {
      for (const attribute of attributes) element.removeAttribute(attribute);
    }
  }
  const walker = document.createTreeWalker(document, 128 /* NodeFilter.SHOW_COMMENT */);
  const comments: Node[] = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  for (const comment of comments) comment.parentNode?.removeChild(comment);
}

function escapeRegExp(text: string): string {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function replaceAll(html: string, pairs: readonly (readonly [string, string])[]): string {
  let result = html;
  for (const [real, fake] of pairs) {
    for (const [from, to] of [
      [real, fake],
      [encodeURIComponent(real), encodeURIComponent(fake)],
    ] as const) {
      result = result.replaceAll(new RegExp(escapeRegExp(from), 'giu'), to);
    }
  }
  return result;
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { replace: { type: 'string', multiple: true, default: [] } },
});
const pairs = values.replace.map((pair) => {
  const index = pair.indexOf('=');
  if (index <= 0) throw new Error(`--replace needs "real=fake", got "${pair}"`);
  return [pair.slice(0, index), pair.slice(index + 1)] as const;
});

for (const file of positionals) {
  const dom = new JSDOM(readFileSync(file, 'utf8'));
  stripDocument(dom.window.document);
  writeFileSync(file, `${replaceAll(dom.serialize(), pairs)}\n`);
  process.stdout.write(`Scrubbed ${file}\n`);
}
