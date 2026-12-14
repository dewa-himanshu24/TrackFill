import { describe, expect, it } from 'vitest';

import { htmlDocument } from '../testing/dom.ts';
import { matchesDomain } from './domains.ts';
import { findSite, hostPatterns, SITES } from './index.ts';
import { linkedin } from './linkedin.ts';

describe('site registry', () => {
  it('finds sites by domain and subdomain only', () => {
    expect(findSite(new URL('https://www.naukri.com/job-listings-x'))?.id).toBe('naukri');
    expect(findSite(new URL('https://wellfound.com/jobs/1'))?.id).toBe('wellfound');
    expect(findSite(new URL('https://notnaukri.com/'))).toBeUndefined();
    expect(matchesDomain('NAUKRI.COM', ['naukri.com'])).toBe(true);
  });

  it('never allows in-page UI on LinkedIn', () => {
    expect(SITES.find((site) => site.id === 'linkedin')?.inPageUi).toBe(false);
    expect(SITES.filter((site) => site.inPageUi).map((site) => site.id)).toEqual([
      'naukri',
      'instahyre',
      'wellfound',
      'cutshort',
    ]);
  });

  it('builds host patterns for the manifest', () => {
    expect(hostPatterns([linkedin])).toEqual([
      'https://linkedin.com/*',
      'https://*.linkedin.com/*',
    ]);
  });

  it('has unique ids, and site parsers return nothing on pages without their markup', () => {
    expect(new Set(SITES.map((site) => site.id)).size).toBe(SITES.length);
    const document = htmlDocument('<h1>x</h1>');
    for (const site of SITES) {
      expect(site.parse(document, new URL(`https://${site.domains[0] ?? ''}/jobs/1`))).toEqual({});
    }
  });

  it('lists a fixture for every site', () => {
    for (const site of SITES) expect(site.fixtures).toContain('job-basic');
  });
});

describe('linkedin', () => {
  it('recognises single postings and canonicalizes their URL', () => {
    const view = new URL(
      'https://www.linkedin.com/jobs/view/senior-engineer-at-acme-4012345678/?trk=x',
    );
    const pane = new URL(
      'https://www.linkedin.com/jobs/search/?currentJobId=4012345678&keywords=go',
    );
    for (const url of [view, pane]) {
      expect(linkedin.isJobPage(url)).toBe(true);
      expect(linkedin.canonicalUrl?.(url)).toBe('https://www.linkedin.com/jobs/view/4012345678/');
    }
  });

  it('ignores profiles, feeds and messages', () => {
    for (const path of [
      '/in/someone/',
      '/feed/',
      '/messaging/thread/1/',
      '/jobs/search/?currentJobId=abc',
    ]) {
      const url = new URL(`https://www.linkedin.com${path}`);
      expect(linkedin.isJobPage(url)).toBe(false);
      expect(linkedin.canonicalUrl?.(url)).toBe(url.href);
    }
  });
});

describe('job pages on in-page boards', () => {
  const cases: [string, string, boolean][] = [
    [
      'naukri',
      'https://www.naukri.com/job-listings-senior-engineer-acme-pune-3-to-5-years-1',
      true,
    ],
    ['naukri', 'https://www.naukri.com/react-jobs-in-pune', false],
    ['instahyre', 'https://www.instahyre.com/job-427641-frontend-developer-at-acme/', true],
    ['instahyre', 'https://www.instahyre.com/candidate/opportunities/', false],
    ['wellfound', 'https://wellfound.com/jobs/4824039-senior-frontend-engineer', true],
    ['wellfound', 'https://wellfound.com/company/acme/jobs/4824039-senior-engineer', true],
    ['wellfound', 'https://wellfound.com/jobs', false],
    ['cutshort', 'https://cutshort.io/job/Full-Stack-Developer-Acme-XNZMDbKf', true],
    ['cutshort', 'https://cutshort.io/jobs', false],
  ];

  it.each(cases)('%s: %s is a job page: %s', (id, url, expected) => {
    expect(SITES.find((site) => site.id === id)?.isJobPage(new URL(url))).toBe(expected);
  });
});
