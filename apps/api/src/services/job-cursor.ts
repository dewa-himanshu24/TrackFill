import { JOB_STAGES, type JobSort } from '@trackfill/shared';
import { z } from 'zod';

import { ValidationError } from '../errors.ts';
import type { JobRow, ListCursor } from '../repositories/jobs-repository.ts';

/** Opaque page cursors: base64url JSON of the sort and the last row's sort values. */
const cursorSchema = z.discriminatedUnion('sort', [
  z.object({
    sort: z.enum(['updated-desc', 'created-desc']),
    at: z.iso.datetime(),
    id: z.uuid(),
  }),
  z.object({ sort: z.literal('company-asc'), company: z.string(), id: z.uuid() }),
  z.object({
    sort: z.literal('board'),
    stageRank: z.int().min(1),
    position: z.string(),
    id: z.uuid(),
  }),
]);

export function encodeCursor(sort: JobSort, row: JobRow): string {
  const value = (() => {
    switch (sort) {
      case 'updated-desc':
        return { sort, at: row.updatedAt.toISOString(), id: row.id };
      case 'created-desc':
        return { sort, at: row.createdAt.toISOString(), id: row.id };
      case 'company-asc':
        return { sort, company: row.company.toLowerCase(), id: row.id };
      case 'board':
        return {
          sort,
          stageRank: JOB_STAGES.indexOf(row.stage) + 1,
          position: row.position,
          id: row.id,
        };
    }
  })();
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function decodeCursor(cursor: string, sort: JobSort): ListCursor {
  let parsed: z.infer<typeof cursorSchema>;
  try {
    parsed = cursorSchema.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')));
  } catch {
    throw new ValidationError([{ path: 'query.cursor', message: 'Invalid cursor' }]);
  }
  if (parsed.sort !== sort) {
    throw new ValidationError([
      { path: 'query.cursor', message: 'Cursor is for a different sort' },
    ]);
  }
  switch (parsed.sort) {
    case 'updated-desc':
    case 'created-desc':
      return { sort: parsed.sort, at: new Date(parsed.at), id: parsed.id };
    case 'company-asc':
    case 'board':
      return parsed;
  }
}
