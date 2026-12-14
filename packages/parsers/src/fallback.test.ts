import { describe, expect, it } from 'vitest';

import { parseFallback } from './fallback.ts';
import { htmlDocument } from './testing/dom.ts';

describe('parseFallback', () => {
  it('prefers Open Graph tags', () => {
    const document = htmlDocument(`<html><head><title>Page</title>
      <meta property="og:title" content="Data Engineer">
      <meta property="og:site_name" content="Acme Careers">
      <meta name="description" content="We are hiring."></head><body><h1>Heading</h1></body></html>`);
    expect(parseFallback(document)).toEqual({
      title: 'Data Engineer',
      company: 'Acme Careers',
      description: 'We are hiring.',
    });
  });

  it('falls back to the heading, then the page title, and uses the selection', () => {
    expect(parseFallback(htmlDocument('<h1> Role </h1>')).title).toBe('Role');
    const untitled = htmlDocument(
      '<html><head><title>Tab title</title></head><body><h1></h1></body></html>',
    );
    expect(parseFallback(untitled, ' Selected\n\n\n\ntext ')).toEqual({
      title: 'Tab title',
      company: undefined,
      description: 'Selected\n\ntext',
    });
  });
});
