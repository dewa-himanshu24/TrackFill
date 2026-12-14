import type { SiteEntry } from '../types.ts';

/**
 * Instahyre: in-page Save button allowed. Job pages are recognised by their JSON-LD or site fields,
 * so `isJobPage` stays broad until a fixture shows the URL pattern.
 */
export const instahyre: SiteEntry = {
  id: 'instahyre',
  name: 'Instahyre',
  domains: ['instahyre.com'],
  inPageUi: true,
  isJobPage: (url) => url.pathname !== '/',
  // TODO(M2, fixture fixtures/instahyre/job-basic.html): site fields and the apply button selector.
  parse: () => ({}),
  applyButtonSelector: null,
  fixtures: [],
};
