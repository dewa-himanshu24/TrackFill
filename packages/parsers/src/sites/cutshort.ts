import type { SiteEntry } from '../types.ts';

/**
 * Cutshort: in-page Save button allowed. Job pages are recognised by their JSON-LD or site fields,
 * so `isJobPage` stays broad until a fixture shows the URL pattern.
 */
export const cutshort: SiteEntry = {
  id: 'cutshort',
  name: 'Cutshort',
  domains: ['cutshort.io'],
  inPageUi: true,
  isJobPage: (url) => url.pathname !== '/',
  // TODO(M2, fixture fixtures/cutshort/job-basic.html): site fields and the apply button selector.
  parse: () => ({}),
  applyButtonSelector: null,
  fixtures: [],
};
