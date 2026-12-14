import { JOB_LIMITS } from '@trackfill/shared';

import { shortText } from '../html-to-text.ts';
import type { JobFields, SiteEntry } from '../types.ts';
import { blockAt, fieldText } from './dom.ts';

const SALARY = /[₹$€£]|\b(?:lpa|inr|usd)\b/iu;
const EXPERIENCE = /\b\d+\s*(?:-\s*\d+\s*)?(?:yrs?|years?)\b/iu;

/** Location, experience and salary sit side by side as icon + text; told apart by content. */
function facts(card: Element): JobFields {
  const leaves = [...card.querySelectorAll('div')].filter(
    (div) => div.children.length === 0 && div.textContent.trim() !== '',
  );
  const experience = leaves.find((div) => EXPERIENCE.test(div.textContent));
  // The facts are siblings: each is a wrapper holding the icon and the text.
  const row = experience?.parentElement?.parentElement;
  const values = [...(row?.children ?? [])].map((fact) => fact.lastElementChild?.textContent ?? '');
  const salary = values.find((value) => SALARY.test(value));
  const location = values.find((value) => !SALARY.test(value) && !EXPERIENCE.test(value));
  return {
    location: shortText(location, JOB_LIMITS.location),
    expText: shortText(experience?.textContent, JOB_LIMITS.expText),
    salaryText: shortText(salary, JOB_LIMITS.salaryText),
  };
}

/**
 * Cutshort (fixture `cutshort/job-basic`: the jobs list with one job expanded). Class names are
 * generated, so the card is found from its job link and read by structure. The job's own
 * `/job/…` link is its URL, so saving from the list or the job page is the same job.
 */
export const cutshort: SiteEntry = {
  id: 'cutshort',
  name: 'Cutshort',
  domains: ['cutshort.io'],
  inPageUi: true,
  isJobPage: (url) => url.pathname.startsWith('/job/'),
  parse(document, url) {
    const link = document.querySelector('h3 a[href*="/job/"]');
    if (link === null) return {};
    // The card: the nearest ancestor that also holds the description (`.prose`).
    let card: Element = link;
    while (card.parentElement !== null && card.querySelector('.prose') === null) {
      card = card.parentElement;
    }
    const heading = link.closest('h3');
    return {
      title: fieldText(link, 'title'),
      company: fieldText(heading?.parentElement?.nextElementSibling, 'company'),
      ...facts(card),
      description: blockAt(card, '.prose'),
      url: new URL(link.getAttribute('href') ?? '', url).href,
    };
  },
  // Its "Apply now" button has no stable attribute to select it by.
  applyButtonSelector: null,
  fixtures: ['job-basic'],
};
