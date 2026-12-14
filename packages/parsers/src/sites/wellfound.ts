import type { SiteEntry } from '../types.ts';
import { blockAt, cls, definition, fieldText, textAt } from './dom.ts';

/** "Senior Frontend Engineer at Amura" → "Senior Frontend Engineer". */
function withoutCompany(heading: string | undefined, company: string | undefined) {
  if (heading === undefined || company === undefined) return heading;
  const suffix = ` at ${company}`;
  return heading.endsWith(suffix) ? heading.slice(0, -suffix.length) : heading;
}

/** "₹35L – ₹45L • No equity" → "₹35L – ₹45L"; nothing when no amount is shown. */
function salary(subheader: string | undefined): string | undefined {
  const first = subheader?.split('•')[0]?.trim();
  return first !== undefined && /\d/u.test(first) ? first : undefined;
}

/** Wellfound job pages (`/jobs/<id>-<slug>`, fixture `wellfound/job-basic`). */
export const wellfound: SiteEntry = {
  id: 'wellfound',
  name: 'Wellfound',
  domains: ['wellfound.com'],
  inPageUi: true,
  isJobPage: (url) => /\/jobs\/\d+/u.test(url.pathname),
  parse(document) {
    const detail = document.querySelector('[data-test="JobDetail"]');
    if (detail === null) return {};
    // The header links the company twice: the logo (no text), then the name.
    const company = fieldText(
      [...document.querySelectorAll('[data-testid="startup-header"] a[href^="/company/"]')].find(
        (link) => link.textContent.trim() !== '',
      ),
      'company',
    );
    return {
      title: withoutCompany(textAt(detail, 'h1', 'title'), company),
      company,
      location: definition(detail, 'Location', 'location'),
      salaryText: salary(textAt(detail, cls('styles_subheader__'), 'salaryText')),
      expText: definition(detail, 'Experience', 'expText'),
      description: blockAt(detail, cls('styles_description__')),
    };
  },
  applyButtonSelector: cls('styles_applyButton__'),
  fixtures: ['job-basic'],
};
