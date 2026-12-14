import type { SiteEntry } from '../types.ts';
import { blockAt, textAt, textsAt } from './dom.ts';

/** Instahyre job pages (`/job-<id>-<slug>/`, fixture `instahyre/job-basic`). */
export const instahyre: SiteEntry = {
  id: 'instahyre',
  name: 'Instahyre',
  domains: ['instahyre.com'],
  inPageUi: true,
  isJobPage: (url) => /^\/job-\d+-/u.test(url.pathname),
  parse(document) {
    const info = document.querySelector('#floating-header .profile-info');
    if (info === null) return {};
    return {
      title: textAt(info, 'h1', 'title'),
      // The heading reads "at GoodScore".
      company: textAt(info, '.company-name', 'company')?.replace(/^at\s+/iu, ''),
      location: textsAt(info, '.job-locations .location-span', 'location'),
      expText: textAt(info, '.job-locations .experience', 'expText'),
      description: blockAt(document, '#job-description .job-description'),
    };
  },
  // The fixture is a closed job, which has no apply button to learn the selector from.
  applyButtonSelector: null,
  fixtures: ['job-basic'],
};
