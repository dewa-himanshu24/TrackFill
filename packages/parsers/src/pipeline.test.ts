import { describe, expect, it } from 'vitest';

import { parseJobPage } from './pipeline.ts';
import { htmlDocument, jsonLdPage } from './testing/dom.ts';

describe('parseJobPage', () => {
  it('uses JSON-LD on a career page and fills gaps from the fallback', () => {
    const document = jsonLdPage(
      { '@type': 'JobPosting', title: 'SRE', hiringOrganization: { name: 'Acme' } },
      '<meta name="description" content="Keep things up.">',
    );
    const result = parseJobPage(document, { url: 'https://jobs.acme.example/sre?utm_source=x' });
    expect(result).toEqual({
      ok: true,
      source: 'career-page',
      fields: {
        title: 'SRE',
        company: 'Acme',
        description: 'Keep things up.',
        url: 'https://jobs.acme.example/sre?utm_source=x',
      },
      missing: ['location', 'salaryText', 'expText'],
      stages: ['json-ld', 'fallback'],
    });
  });

  it('reports a failure with what it found when required fields are missing', () => {
    const result = parseJobPage(htmlDocument('<title>Some blog</title>'), {
      url: 'https://blog.example/post',
      selection: 'Hiring a writer',
    });
    expect(result).toMatchObject({
      ok: false,
      source: 'other',
      missingRequired: ['company'],
      fields: {
        title: 'Some blog',
        description: 'Hiring a writer',
        url: 'https://blog.example/post',
      },
    });
  });

  it('labels registry sites and canonicalizes LinkedIn URLs', () => {
    const result = parseJobPage(htmlDocument('<h1>Engineer</h1>'), {
      url: 'https://www.linkedin.com/jobs/search/?currentJobId=123',
    });
    expect(result.source).toBe('linkedin');
    expect(result.fields.url).toBe('https://www.linkedin.com/jobs/view/123/');
  });

  it("uses the posting's own link when the site finds one on a list page", () => {
    const result = parseJobPage(
      htmlDocument('<div><h3><a href="/job/Engineer-abc">Engineer</a></h3></div>'),
      { url: 'https://cutshort.io/jobs?q=react' },
    );
    expect(result.fields.url).toBe('https://cutshort.io/job/Engineer-abc');
  });
});
