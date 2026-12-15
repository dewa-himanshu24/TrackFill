import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { emptyProfile, lakhsToMoney, type Profile, unitsToMoney } from '@trackfill/shared';
import { describe, expect, it } from 'vitest';

import { htmlDocument } from '../testing/dom.ts';
import { planFill } from './plan.ts';

/**
 * Saved application forms (`fixtures/<site>/form-*.html`, docs/testing/fixtures.md): each one's
 * `form-*.expected.json` lists which profile field every filled control gets, keyed by the
 * control's id (or name), and how many controls count as fillable.
 */
const FIXTURES_DIR = join(import.meta.dirname, '../../../../fixtures');

interface ExpectedFill {
  /** The URL the form was saved from. */
  readonly url: string;
  readonly country: 'IN' | 'US';
  readonly fillable: number;
  readonly fields: Record<string, string>;
}

/** A complete, made-up profile, so every question the form asks has an answer. */
function fullProfile(country: 'IN' | 'US'): Profile {
  const base = emptyProfile(country);
  return {
    ...base,
    fullName: 'Test User',
    email: 'test.user@example.com',
    phone: '+91 00000 00000',
    city: 'Pune',
    linkedinUrl: 'https://www.linkedin.com/in/test-user-example',
    githubUrl: 'https://github.com/test-user-example',
    portfolioUrl: 'https://test-user.example.com',
    yearsOfExperience: 4,
    skills: ['TypeScript', 'React'],
    resume: { fileName: 'Test User.pdf', sizeBytes: 1024, uploadedAt: '2026-12-15T00:00:00.000Z' },
    india: {
      currentCtc: lakhsToMoney(12),
      expectedCtc: lakhsToMoney(18),
      noticePeriodDays: 30,
      preferredCities: ['Pune'],
    },
    us: {
      desiredSalary: unitsToMoney(150_000, 'USD'),
      workAuthorization: 'citizen',
      needsSponsorship: false,
      willingToRelocate: true,
      selfId: base.us.selfId,
    },
  };
}

function formCases(): [string, string][] {
  return readdirSync(FIXTURES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((dir) =>
      readdirSync(join(FIXTURES_DIR, dir.name))
        .filter((name) => name.startsWith('form-') && name.endsWith('.html'))
        .map((name): [string, string] => [dir.name, name.replace(/\.html$/u, '')]),
    );
}

/** The control's id, or its name where the id is missing or empty (Zoho renders `id=""`). */
const keyOf = (control: Element) =>
  [control.getAttribute('id'), control.getAttribute('name')].find(
    (key) => key !== null && key !== '',
  ) ?? '?';

describe('application form fixtures', () => {
  it('there is at least one', () => {
    expect(formCases().length).toBeGreaterThan(0);
  });

  it.each(formCases())('%s/%s fills the expected fields', (site, name) => {
    const expectedPath = join(FIXTURES_DIR, site, `${name}.expected.json`);
    expect(existsSync(expectedPath), `${site}/${name}.expected.json is missing`).toBe(true);
    const expected = JSON.parse(readFileSync(expectedPath, 'utf8')) as ExpectedFill;
    const document = htmlDocument(readFileSync(join(FIXTURES_DIR, site, `${name}.html`), 'utf8'));
    const plan = planFill(document, fullProfile(expected.country), () => true);
    const fields = Object.fromEntries(
      plan.items.map((item) => [keyOf(item.controls[0] ?? document.body), item.field]),
    );
    expect(fields).toEqual(expected.fields);
    expect(plan.fillable).toBe(expected.fillable);
  });
});
