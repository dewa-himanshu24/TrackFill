/**
 * Scrubs a hand-saved fixture page in place (docs/testing/fixtures.md):
 *
 *   node scripts/scrub-fixture.ts <file.html> --replace "Real Name=Test User" --replace ...
 *
 * Keeps the markup and JSON-LD the parsers read. Removes every other script, styles, SVG
 * drawings, iframes, comments, image sources and hidden-input values, which carry the signed-in
 * user's records, tracking ids and tokens. Then replaces each given string (any case, and its
 * URL-encoded form) with its fake. Check the result by eye: it can't find names it isn't given.
 *
 * `--clear-form` also empties every answer in the page's forms (typed values, ticks, chosen
 * options), for application forms saved after they were filled in: autofill tests need the
 * empty form, and the answers are the user's own data.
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
  // Inertia apps (Greenhouse's job boards) embed the signed-in user's page state, with ids,
  // tokens and recent searches, as JSON in one attribute.
  '[data-page]': ['data-page'],
  // Captcha site keys are public, but the secret scanner can't tell them from API keys.
  '[data-sitekey]': ['data-sitekey'],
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

const ANSWER_INPUTS =
  'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"])';

function clearForms(document: Document): void {
  for (const input of document.querySelectorAll(ANSWER_INPUTS)) {
    input.removeAttribute('value');
    input.removeAttribute('checked');
  }
  for (const textarea of document.querySelectorAll('textarea')) textarea.textContent = '';
  for (const option of document.querySelectorAll('option[selected]')) {
    option.removeAttribute('selected');
  }
  // react-select dropdowns show the chosen answer as a div; put back the empty placeholder.
  for (const chosen of document.querySelectorAll('[class*="__single-value"]')) {
    const prefix = /([\w-]+)__single-value/u.exec(chosen.className)?.[1] ?? 'select';
    chosen.className = `${prefix}__placeholder`;
    chosen.textContent = 'Select...';
  }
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
  options: {
    replace: { type: 'string', multiple: true, default: [] },
    'clear-form': { type: 'boolean', default: false },
  },
});
const pairs = values.replace.map((pair) => {
  const index = pair.indexOf('=');
  if (index <= 0) throw new Error(`--replace needs "real=fake", got "${pair}"`);
  return [pair.slice(0, index), pair.slice(index + 1)] as const;
});

for (const file of positionals) {
  // Trimmed: a trailing newline would be parsed into <body> and grow on every run.
  const dom = new JSDOM(readFileSync(file, 'utf8').trimEnd());
  stripDocument(dom.window.document);
  if (values['clear-form']) clearForms(dom.window.document);
  // Exactly one trailing newline, so scrubbing a scrubbed file changes nothing.
  writeFileSync(file, `${replaceAll(dom.serialize(), pairs).trimEnd()}\n`);
  process.stdout.write(`Scrubbed ${file}\n`);
}
