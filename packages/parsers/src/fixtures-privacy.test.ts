import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Guardrail from PROMPT.md §0.1: saved pages may contain the logged-in user's own
// details, so no fixture may contain an email address or an Indian phone number.
const FIXTURES_DIR = join(import.meta.dirname, '../../../fixtures');

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/giu;
// Optional +91 / 0 prefix, then a 10-digit mobile starting 6-9, with an optional space or dash
// between any two digits (98765 43210, 987-654-3210, 9876543210).
const INDIAN_MOBILE = /(?<!\d)(?:\+?91[\s-]?|0)?[6-9](?:[\s-]?\d){9}(?!\d)/gu;
// Obvious fakes used when scrubbing are allowed.
const ALLOWED_EMAIL_DOMAINS = ['example.com', 'example.org', 'example.net'];

function listFixtureFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return listFixtureFiles(path);
    return /\.(html|json)$/u.test(entry.name) ? [path] : [];
  });
}

export function findPersonalData(content: string): string[] {
  const emails = [...content.matchAll(EMAIL)]
    .map((match) => match[0])
    .filter(
      (email) =>
        !ALLOWED_EMAIL_DOMAINS.some((domain) => email.toLowerCase().endsWith(`@${domain}`)),
    );
  const phones = [...content.matchAll(INDIAN_MOBILE)].map((match) => match[0]);
  return [...emails, ...phones];
}

describe('findPersonalData', () => {
  it('flags real-looking emails and Indian mobile numbers', () => {
    expect(findPersonalData('mail me at priya.k@gmail.com')).toEqual(['priya.k@gmail.com']);
    expect(findPersonalData('call +91 98765 43210')).toHaveLength(1);
    expect(findPersonalData('call 9876543210')).toHaveLength(1);
    expect(findPersonalData('call 09876-543210')).toHaveLength(1);
    expect(findPersonalData('call 987-654-3210')).toHaveLength(1);
  });

  it('allows example.com fakes and ordinary numbers', () => {
    expect(findPersonalData('jane.doe@example.com')).toEqual([]);
    expect(findPersonalData('salary 1500000, job id 123456789012')).toEqual([]);
  });
});

describe('fixtures', () => {
  it('contain no personal data', () => {
    const offenders = listFixtureFiles(FIXTURES_DIR).flatMap((file) =>
      findPersonalData(readFileSync(file, 'utf8')).map(
        (hit) => `${relative(FIXTURES_DIR, file)}: ${hit}`,
      ),
    );
    expect(offenders).toEqual([]);
  });
});
