import type { JobFields } from '@trackfill/parsers';
import type { JobSource } from '@trackfill/shared';

import type { PageRead } from '../lib/page-reader.ts';

export const FIELD_NAMES = [
  'title',
  'company',
  'location',
  'salaryText',
  'expText',
  'url',
  'description',
] as const;
export type FieldName = (typeof FIELD_NAMES)[number];

/** The editable job the popup shows before saving. */
export interface Draft {
  readonly fields: Record<FieldName, string>;
  readonly source: JobSource;
  /** Why the user should check the fields: some were missing, or the page couldn't be read. */
  readonly note: 'missing' | 'unreadable' | undefined;
}

function filled(fields: JobFields): Record<FieldName, string> {
  return Object.fromEntries(FIELD_NAMES.map((name) => [name, fields[name] ?? ''])) as Record<
    FieldName,
    string
  >;
}

export function draftFromRead(read: PageRead): Draft {
  if (read.kind === 'parsed') {
    const required =
      read.parse.fields.title !== undefined && read.parse.fields.company !== undefined;
    return {
      fields: filled(read.parse.fields),
      source: read.parse.source,
      note: required ? undefined : 'missing',
    };
  }
  // Pre-filled from the tab, like "Save this page" (PROMPT.md §3.3).
  return {
    fields: filled({ title: read.title, url: read.url }),
    source: 'other',
    note: 'unreadable',
  };
}
