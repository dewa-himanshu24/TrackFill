import { describe, expect, it } from 'vitest';

import { htmlDocument } from '../testing/dom.ts';
import { cutshort } from './cutshort.ts';
import { cls, definition, textsAt } from './dom.ts';
import { instahyre } from './instahyre.ts';
import { linkedin } from './linkedin.ts';
import { naukri } from './naukri.ts';
import { wellfound } from './wellfound.ts';

// Edge cases the fixtures don't show. Whole pages are covered by fixtures.test.ts.

describe('site parser helpers', () => {
  it('matches hashed class names by their stable part', () => {
    const document = htmlDocument('<p class="styles_jhc__exp__k_giM">3 years</p>');
    expect(document.querySelector(cls('jhc__exp__'))?.textContent).toBe('3 years');
  });

  it('joins repeated values once each and reads definition lists', () => {
    const document = htmlDocument(
      '<a>Pune</a><a>Mumbai</a><a>Pune</a><dl><dt>Experience</dt><dd>2+ years</dd><dt>Job type</dt><span>x</span></dl>',
    );
    expect(textsAt(document, 'a', 'location')).toBe('Pune, Mumbai');
    expect(definition(document, 'experience', 'expText')).toBe('2+ years');
    expect(definition(document, 'Job type', 'expText')).toBeUndefined();
    expect(definition(document, 'Salary', 'salaryText')).toBeUndefined();
  });
});

describe('naukri', () => {
  it('leaves out a salary that is not disclosed', () => {
    const document = htmlDocument(
      '<section id="job_header"><h1>Engineer</h1><div class="styles_jhc__salary__x"><span>Not Disclosed</span></div></section>',
    );
    expect(naukri.parse(document, new URL('https://www.naukri.com/job-listings-1'))).toMatchObject({
      title: 'Engineer',
      salaryText: undefined,
    });
  });
});

describe('instahyre', () => {
  it('drops the "at" before the company name', () => {
    const document = htmlDocument(
      '<div id="floating-header"><div class="profile-info"><h1>Engineer</h1><h2 class="company-name">at  Acme</h2></div></div>',
    );
    expect(instahyre.parse(document, new URL('https://www.instahyre.com/job-1-x/'))).toMatchObject({
      title: 'Engineer',
      company: 'Acme',
    });
  });
});

describe('wellfound', () => {
  const page = (heading: string, subheader: string) =>
    htmlDocument(
      `<div data-testid="startup-header"><a href="/company/acme"></a><a href="/company/acme">Acme</a></div>
       <div data-test="JobDetail"><h1>${heading}</h1><span class="styles_subheader__x">${subheader}</span></div>`,
    );
  const url = new URL('https://wellfound.com/jobs/1-engineer');

  it('keeps a title that does not end with the company, and skips a salary with no amount', () => {
    expect(
      wellfound.parse(page('Engineer (Remote)', 'No salary listed • 0.1% equity'), url),
    ).toMatchObject({
      title: 'Engineer (Remote)',
      company: 'Acme',
      salaryText: undefined,
    });
  });

  it('strips " at Company" and reads the salary range', () => {
    expect(
      wellfound.parse(page('Engineer at Acme', '$120k – $150k • 0.1% equity'), url),
    ).toMatchObject({
      title: 'Engineer',
      salaryText: '$120k – $150k',
    });
  });
});

describe('linkedin', () => {
  const url = new URL('https://www.linkedin.com/jobs/view/1/');

  it('falls back to the document title when the card is not on the page', () => {
    const document = htmlDocument(
      '<title>Data Engineer | Globex | LinkedIn</title><div data-testid="expandable-text-box"><p>Build pipelines.</p></div>',
    );
    expect(linkedin.parse(document, url)).toEqual({
      title: 'Data Engineer',
      company: 'Globex',
      location: undefined,
      description: 'Build pipelines.',
    });
  });

  it('ignores titles of other LinkedIn pages', () => {
    const document = htmlDocument('<title>(3) Feed | LinkedIn</title>');
    expect(linkedin.parse(document, url)).toMatchObject({ title: undefined, company: undefined });
  });
});

describe('cutshort', () => {
  it('reads a card without salary or description, resolving the job link', () => {
    const document = htmlDocument(
      `<div><div><h3><a href="/job/Engineer-Acme-abc">Engineer</a></h3></div><div><span>Acme</span></div>
       <div><div><i></i><div>Pune</div></div><div><i></i><div>2 - 4 yrs</div></div></div></div>`,
    );
    expect(cutshort.parse(document, new URL('https://cutshort.io/jobs'))).toEqual({
      title: 'Engineer',
      company: 'Acme',
      location: 'Pune',
      expText: '2 - 4 yrs',
      salaryText: undefined,
      description: undefined,
      url: 'https://cutshort.io/job/Engineer-Acme-abc',
    });
  });
});
