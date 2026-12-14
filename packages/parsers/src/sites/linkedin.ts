import { unlessPlaceholder } from '../text.ts';
import type { JobFields, SiteEntry } from '../types.ts';
import { blockText, fieldText } from './dom.ts';

const JOB_VIEW = /^\/jobs\/view\/(?:[^/]*-)?(\d+)\/?$/u;

function jobId(url: URL): string | undefined {
  const fromPath = JOB_VIEW.exec(url.pathname)?.[1];
  if (fromPath !== undefined) return fromPath;
  // Search and collections panes show one posting, named by `currentJobId`.
  const current = url.searchParams.get('currentJobId');
  return current !== null && /^\d+$/u.test(current) ? current : undefined;
}

/** Paragraphs after `start` in document order, skipping those around it and empty ones. */
function paragraphsAfter(document: Document, start: Element): Element[] {
  return [...document.querySelectorAll('p')].filter(
    (p) =>
      (start.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
      !p.contains(start) &&
      p.textContent.trim() !== '',
  );
}

/** The job description: the expandable text after the "About the job" heading, or the first one. */
function description(document: Document): string | undefined {
  const heading = [...document.querySelectorAll('h2')].find(
    (h2) => h2.textContent.trim() === 'About the job',
  );
  const boxes = [...document.querySelectorAll('[data-testid="expandable-text-box"]')];
  const box =
    boxes.find(
      (element) =>
        heading !== undefined &&
        (heading.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
    ) ?? boxes[0];
  return blockText(box);
}

/** "Staff Engineer | Zamp | LinkedIn": a backup for the title and company. */
function fromDocumentTitle(document: Document): JobFields {
  const parts = document.title.split(' | ').map((part) => part.trim());
  if (parts.length !== 3 || parts[2] !== 'LinkedIn') return {};
  return { title: parts[0], company: parts[1] };
}

/**
 * The job card has generated class names, so it is read by structure: the first company link,
 * then the next paragraph (the title), then the one after (location · posted · applicants).
 */
function parseCard(document: Document): JobFields {
  const companyLink = [...document.querySelectorAll('a[href*="/company/"]')].find(
    (link) => link.textContent.trim() !== '',
  );
  if (companyLink === undefined) return {};
  const [title, meta] = paragraphsAfter(document, companyLink);
  return {
    company: fieldText(companyLink, 'company'),
    title: fieldText(title, 'title'),
    location: unlessPlaceholder(fieldText(meta?.querySelector('span'), 'location')),
  };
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
  parse(document) {
    const card = parseCard(document);
    const backup = fromDocumentTitle(document);
    return {
      ...card,
      title: card.title ?? backup.title,
      company: card.company ?? backup.company,
      description: description(document),
    };
  },
  // No in-page UI on LinkedIn, so nothing watches its apply button.
  applyButtonSelector: null,
  fixtures: ['job-basic'],
};
