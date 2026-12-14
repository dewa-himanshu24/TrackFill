import type { JobSource } from '@trackfill/shared';

/** The job fields a page can give us; every one is optional until the pipeline merges them. */
export interface JobFields {
  readonly title?: string | undefined;
  readonly company?: string | undefined;
  readonly location?: string | undefined;
  readonly salaryText?: string | undefined;
  readonly expText?: string | undefined;
  readonly description?: string | undefined;
  readonly url?: string | undefined;
}

export type JobField = keyof JobFields;

export const JOB_FIELDS = [
  'title',
  'company',
  'location',
  'salaryText',
  'expText',
  'description',
  'url',
] as const satisfies readonly JobField[];

/** A job needs these to be saved without the user typing them. */
export const REQUIRED_FIELDS = ['title', 'company'] as const satisfies readonly JobField[];

/** Registry ids: the job sources that are real sites. */
export type SiteId = Exclude<JobSource, 'manual' | 'career-page' | 'other'>;

export type ParserStage = 'json-ld' | 'site' | 'fallback';

interface ParseBase {
  /** Where the job came from: the site's registry id, `career-page` for JSON-LD elsewhere, or `other`. */
  readonly source: JobSource;
  readonly fields: JobFields & { readonly url: string };
  /** Fields no stage found, required or not (reported as parser telemetry, never with content). */
  readonly missing: readonly JobField[];
  /** Stages that contributed at least one field. */
  readonly stages: readonly ParserStage[];
}

/** PROMPT.md §7.3: each parse returns a parsed job, or a failure listing the missing fields. */
export type ParseResult =
  | (ParseBase & { readonly ok: true })
  | (ParseBase & { readonly ok: false; readonly missingRequired: readonly JobField[] });

/** One entry in the site registry (PROMPT.md §3.3, ADR 0013). */
export interface SiteEntry {
  readonly id: SiteId;
  readonly name: string;
  /** Registrable domains; subdomains match too. */
  readonly domains: readonly string[];
  /** Whether the extension may add UI (the Save button) to this site's pages. Never on LinkedIn. */
  readonly inPageUi: boolean;
  /** Whether the URL is a single job posting. */
  isJobPage(url: URL): boolean;
  /** Site-specific fields; an empty object when the page gives none. */
  parse(document: Document, url: URL): JobFields;
  /** The posting's stable URL when the page URL varies (search panes, tracking). */
  canonicalUrl?(url: URL): string;
  /** CSS selector for the board's own apply button; null until a fixture shows it. */
  readonly applyButtonSelector: string | null;
  /** Fixture cases under `fixtures/<id>/`, without the extension. */
  readonly fixtures: readonly string[];
}
