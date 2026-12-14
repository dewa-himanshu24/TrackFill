import { describe, expect, it } from 'vitest';

import { parseJsonLd } from './jsonld.ts';
import { htmlDocument, jsonLdPage } from './testing/dom.ts';

const posting = {
  '@context': 'https://schema.org',
  '@type': 'JobPosting',
  title: 'Backend Engineer &amp; Lead',
  hiringOrganization: { '@type': 'Organization', name: 'Acme Labs' },
  jobLocation: [
    {
      '@type': 'Place',
      address: { addressLocality: 'Bengaluru', addressRegion: 'Karnataka', addressCountry: 'IN' },
    },
    { '@type': 'Place', address: { addressLocality: 'Pune', addressCountry: { name: 'IN' } } },
  ],
  jobLocationType: 'TELECOMMUTE',
  baseSalary: {
    '@type': 'MonetaryAmount',
    currency: 'INR',
    value: { '@type': 'QuantitativeValue', minValue: 1500000, maxValue: 2500000, unitText: 'YEAR' },
  },
  experienceRequirements: { '@type': 'OccupationalExperienceRequirements', monthsOfExperience: 36 },
  description: '<p>Build things.</p><ul><li>Go</li><li>Postgres</li></ul>',
  url: 'https://careers.acme.example/jobs/42',
};

describe('parseJsonLd', () => {
  it('reads every field of a JobPosting', () => {
    expect(parseJsonLd(jsonLdPage(posting))).toEqual({
      title: 'Backend Engineer & Lead',
      company: 'Acme Labs',
      location: 'Bengaluru, Karnataka, IN; Pune, IN; Remote',
      salaryText: 'INR 15,00,000–25,00,000 a year',
      expText: '3+ years',
      description: 'Build things.\n\n• Go\n• Postgres',
      url: 'https://careers.acme.example/jobs/42',
    });
  });

  it('finds a posting inside @graph and skips broken scripts', () => {
    const document = htmlDocument(`<html><head>
      <script type="application/ld+json">{ not json</script>
      <script type="application/ld+json">${JSON.stringify({ '@graph': [{ '@type': 'Organization' }, { ...posting, '@type': ['Thing', 'JobPosting'] }] })}</script>
    </head></html>`);
    expect(parseJsonLd(document)?.company).toBe('Acme Labs');
  });

  it('returns undefined when there is no JobPosting', () => {
    expect(parseJsonLd(jsonLdPage({ '@type': 'Organization', name: 'Acme' }))).toBeUndefined();
    expect(parseJsonLd(htmlDocument('<p>nothing</p>'))).toBeUndefined();
  });

  it('handles the other shapes boards use', () => {
    const fields = parseJsonLd(
      jsonLdPage({
        '@type': 'JobPosting',
        title: 'Designer',
        hiringOrganization: 'Studio',
        jobLocation: { address: 'Mumbai' },
        baseSalary: { currency: 'USD', value: 120000 },
        experienceRequirements: '2-4 years',
        url: 'javascript:alert(1)',
      }),
    );
    expect(fields).toMatchObject({
      title: 'Designer',
      company: 'Studio',
      location: 'Mumbai',
      salaryText: 'USD 120,000',
      expText: '2-4 years',
      url: undefined,
    });
  });

  it('reads address parts given as arrays and skips "-" placeholders (Naukri)', () => {
    const fields = parseJsonLd(
      jsonLdPage({
        '@type': 'JobPosting',
        title: 'Engineer',
        jobLocation: {
          address: {
            addressLocality: ['Mumbai'],
            addressRegion: ['Mumbai'],
            streetAddress: ['-'],
            addressCountry: '-',
          },
        },
      }),
    );
    expect(fields?.location).toBe('Mumbai');
    const unknown = parseJsonLd(
      jsonLdPage({ '@type': 'JobPosting', title: 'x', jobLocation: { address: '-' } }),
    );
    expect(unknown?.location).toBeUndefined();
  });

  it('formats months of experience and leaves out bad salaries', () => {
    const fields = parseJsonLd(
      jsonLdPage({
        '@type': 'JobPosting',
        title: 'Intern',
        experienceRequirements: { monthsOfExperience: '6' },
        baseSalary: { currency: 'INR', value: { value: 'n/a' } },
      }),
    );
    expect(fields?.expText).toBe('6+ months');
    expect(fields?.salaryText).toBeUndefined();
    expect(
      parseJsonLd(
        jsonLdPage({
          '@type': 'JobPosting',
          experienceRequirements: { monthsOfExperience: 12 },
          baseSalary: '₹10 LPA',
        }),
      ),
    ).toMatchObject({ expText: '1+ year', salaryText: '₹10 LPA' });
  });
});
