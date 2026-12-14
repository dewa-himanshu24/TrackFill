import type { JobSource } from '@trackfill/shared';

import { parseFallback } from './fallback.ts';
import { parseJsonLd } from './jsonld.ts';
import { findSite } from './sites/index.ts';
import {
  JOB_FIELDS,
  type JobField,
  type JobFields,
  type ParseResult,
  type ParserStage,
  REQUIRED_FIELDS,
  type SiteEntry,
} from './types.ts';

export interface ParseOptions {
  /** The page's URL (`location.href`). */
  readonly url: string;
  /** Text the user selected, used as the description by the fallback. */
  readonly selection?: string | undefined;
}

type MutableFields = Partial<Record<JobField, string>>;

/** Merges stage results field by field; the first stage that has a field wins it. */
function merge(stages: readonly (readonly [ParserStage, JobFields | undefined])[]): {
  fields: MutableFields;
  used: ParserStage[];
} {
  const fields: MutableFields = {};
  const used = new Set<ParserStage>();
  for (const [stage, found] of stages) {
    if (found === undefined) continue;
    for (const field of JOB_FIELDS) {
      const value = found[field];
      if (fields[field] === undefined && value !== undefined && value !== '') {
        fields[field] = value;
        used.add(stage);
      }
    }
  }
  return { fields, used: [...used] };
}

/**
 * The page's own URL identifies the posting for duplicate checks. A site may canonicalize it, or
 * read the posting's own link when the page lists several (Cutshort's jobs list).
 */
function postingUrl(pageUrl: URL, site: SiteEntry | undefined, found: JobFields | undefined) {
  return site?.canonicalUrl?.(pageUrl) ?? found?.url ?? pageUrl.href;
}

/**
 * Parses the job on the page the user is viewing (PROMPT.md §7.3): JSON-LD `JobPosting`, then the
 * site's parser, then the generic fallback. The first stage that finds a field wins it.
 */
export function parseJobPage(document: Document, options: ParseOptions): ParseResult {
  const pageUrl = new URL(options.url);
  const site = findSite(pageUrl);
  const jsonLd = parseJsonLd(document);
  const siteFields = site?.parse(document, pageUrl);
  const { fields, used } = merge([
    ['json-ld', jsonLd],
    ['site', siteFields],
    ['fallback', parseFallback(document, options.selection)],
  ]);
  const url = postingUrl(pageUrl, site, siteFields);
  const source: JobSource = site?.id ?? (jsonLd === undefined ? 'other' : 'career-page');
  const missing = JOB_FIELDS.filter((field) => field !== 'url' && fields[field] === undefined);
  const missingRequired = REQUIRED_FIELDS.filter((field) => fields[field] === undefined);
  const base = {
    source,
    fields: { ...fields, url },
    missing,
    stages: used,
  };
  return missingRequired.length === 0
    ? { ...base, ok: true }
    : { ...base, ok: false, missingRequired };
}
