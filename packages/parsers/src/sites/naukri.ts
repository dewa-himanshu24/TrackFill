import { unlessPlaceholder } from '../text.ts';
import type { SiteEntry } from '../types.ts';
import { blockAt, cls, textAt, textsAt } from './dom.ts';

/**
 * Naukri job pages (`/job-listings-…`, fixture `naukri/job-basic`). Most fields also come from the
 * page's JSON-LD, which wins the merge; this reads the visible header for what JSON-LD lacks.
 */
export const naukri: SiteEntry = {
  id: 'naukri',
  name: 'Naukri',
  domains: ['naukri.com'],
  inPageUi: true,
  isJobPage: (url) => url.pathname.startsWith('/job-listings-'),
  parse(document) {
    const header = document.querySelector('#job_header');
    if (header === null) return {};
    return {
      title: textAt(header, 'h1', 'title'),
      company: textAt(header, `${cls('jd-header-comp-name__')} a`, 'company'),
      location: textsAt(header, `${cls('jhc__location__')} a`, 'location'),
      salaryText: unlessPlaceholder(textAt(header, cls('jhc__salary__'), 'salaryText')),
      expText: textAt(header, cls('jhc__exp__'), 'expText'),
      description: blockAt(document, cls('JDC__dang-inner-html__')),
    };
  },
  // Two of them: in the header and in the sticky bar that replaces it on scroll.
  applyButtonSelector: '#apply-button',
  fixtures: ['job-basic'],
};
