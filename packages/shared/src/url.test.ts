import { describe, expect, it } from 'vitest';

import { normalizeJobUrl } from './url.ts';

describe('normalizeJobUrl', () => {
  it('gives the same result for the same posting written differently', () => {
    const variants = [
      'https://www.Example.com/jobs/123/?utm_source=x&b=2&a=1#apply',
      'https://example.com/jobs/123?a=1&b=2',
      'https://EXAMPLE.com:443/jobs/123?b=2&a=1&ref=feed&trk=abc',
    ];
    const normalized = new Set(variants.map(normalizeJobUrl));
    expect([...normalized]).toEqual(['https://example.com/jobs/123?a=1&b=2']);
  });

  it('keeps query parameters that identify the job', () => {
    expect(normalizeJobUrl('https://example.com/view?jobId=42&utm_medium=email')).toBe(
      'https://example.com/view?jobId=42',
    );
  });

  it('keeps the root path and different paths apart', () => {
    expect(normalizeJobUrl('https://example.com/')).toBe('https://example.com/');
    expect(normalizeJobUrl('https://example.com/a')).not.toBe(
      normalizeJobUrl('https://example.com/b'),
    );
  });
});
