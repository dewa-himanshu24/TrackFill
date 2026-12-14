import type { SiteEntry } from '../types.ts';

const JOB_VIEW = /^\/jobs\/view\/(?:[^/]*-)?(\d+)\/?$/u;

function jobId(url: URL): string | undefined {
  const fromPath = JOB_VIEW.exec(url.pathname)?.[1];
  if (fromPath !== undefined) return fromPath;
  // Search and collections panes show one posting, named by `currentJobId`.
  const current = url.searchParams.get('currentJobId');
  return current !== null && /^\d+$/u.test(current) ? current : undefined;
}

/**
 * LinkedIn: no in-page UI, ever (PROMPT.md §1 hard rules). The popup or side panel reads the one
 * posting on screen after a click. Only job URLs count; profiles, feeds and messages never parse.
 */
export const linkedin: SiteEntry = {
  id: 'linkedin',
  name: 'LinkedIn',
  domains: ['linkedin.com'],
  inPageUi: false,
  isJobPage: (url) => url.pathname.startsWith('/jobs/') && jobId(url) !== undefined,
  canonicalUrl(url) {
    const id = jobId(url);
    return id === undefined ? url.href : `https://www.linkedin.com/jobs/view/${id}/`;
  },
  // TODO(M2, fixture fixtures/linkedin/job-basic.html): site fields once the page is saved.
  parse: () => ({}),
  applyButtonSelector: null,
  fixtures: [],
};
