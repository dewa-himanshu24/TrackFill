import type { SiteEntry } from '../types.ts';

/**
 * Naukri: in-page Save button allowed. Job pages are recognised by their JSON-LD or site fields,
 * so `isJobPage` stays broad until a fixture shows the URL pattern.
 */
export const naukri: SiteEntry = {
  id: 'naukri',
  name: 'Naukri',
  domains: ['naukri.com'],
  inPageUi: true,
  isJobPage: (url) => url.pathname !== '/',
  // TODO(M2, fixture fixtures/naukri/job-basic.html): site fields and the apply button selector.
  parse: () => ({}),
  applyButtonSelector: null,
  fixtures: [],
};
