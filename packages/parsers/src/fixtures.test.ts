import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { parseJobPage } from './pipeline.ts';
import { SITES } from './sites/index.ts';
import { htmlDocument } from './testing/dom.ts';

/**
 * Fixture snapshots (PROMPT.md §6, §7.3): every job page `fixtures/<site>/<case>.html` with an
 * `<case>.expected.json` must parse to exactly that. Application forms (`form-*.html`) are tested
 * by `autofill/fixtures.test.ts`. See docs/testing/fixtures.md.
 */
const FIXTURES_DIR = join(import.meta.dirname, '../../../fixtures');

interface Expected {
  /** The URL the page was saved from. */
  readonly url: string;
  readonly result: unknown;
}

function fixtureCases(): [string, string][] {
  return readdirSync(FIXTURES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((dir) =>
      readdirSync(join(FIXTURES_DIR, dir.name))
        .filter((name) => name.endsWith('.html') && !name.startsWith('form-'))
        .map((name): [string, string] => [dir.name, name.replace(/\.html$/u, '')]),
    );
}

describe('fixtures', () => {
  it('every fixture named in the registry exists, with its expected snapshot', () => {
    const missing = SITES.flatMap((site) =>
      site.fixtures.flatMap((name) =>
        ['html', 'expected.json']
          .map((extension) => join(site.id, `${name}.${extension}`))
          .filter((path) => !existsSync(join(FIXTURES_DIR, path))),
      ),
    );
    expect(missing).toEqual([]);
  });

  it.each(fixtureCases())('%s/%s parses to its expected snapshot', (site, name) => {
    const expectedPath = join(FIXTURES_DIR, site, `${name}.expected.json`);
    expect(existsSync(expectedPath), `${site}/${name}.expected.json is missing`).toBe(true);
    const expected = JSON.parse(readFileSync(expectedPath, 'utf8')) as Expected;
    const document = htmlDocument(readFileSync(join(FIXTURES_DIR, site, `${name}.html`), 'utf8'));
    expect(parseJobPage(document, { url: expected.url })).toEqual(expected.result);
  });
});
