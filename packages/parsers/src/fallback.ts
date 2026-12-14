import { JOB_LIMITS } from '@trackfill/shared';

import { clampText, elementToText, shortText } from './html-to-text.ts';
import type { JobFields } from './types.ts';

function meta(document: Document, ...names: string[]): string | undefined {
  for (const name of names) {
    const element = document.querySelector<HTMLMetaElement>(
      `meta[property="${name}"], meta[name="${name}"]`,
    );
    const content = element?.content.trim();
    if (content !== undefined && content !== '') return content;
  }
  return undefined;
}

/**
 * The generic "Save this page" fallback (PROMPT.md §3.3): page title, URL and the user's text
 * selection. It works on any page, so it never guesses fields a page doesn't state.
 */
export function parseFallback(document: Document, selection?: string): JobFields {
  const heading = document.querySelector('h1');
  const selected = selection === undefined ? '' : selection.trim();
  const titles = [
    meta(document, 'og:title', 'twitter:title'),
    heading === null ? undefined : elementToText(heading, JOB_LIMITS.title),
    document.title,
  ];
  return {
    title: titles.map((title) => shortText(title, JOB_LIMITS.title)).find(Boolean),
    company: shortText(meta(document, 'og:site_name'), JOB_LIMITS.company),
    description:
      selected === ''
        ? shortText(meta(document, 'og:description', 'description'), JOB_LIMITS.description)
        : clampText(selected.replace(/\n{3,}/gu, '\n\n'), JOB_LIMITS.description),
  };
}
