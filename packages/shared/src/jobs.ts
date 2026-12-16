import { z } from 'zod';

import { jobEventIdSchema, jobIdSchema } from './ids.ts';
import { pageQuerySchema, pageSchema } from './pagination.ts';
import { reminderSchema } from './reminders.ts';
import { JOB_STAGES } from './stages.ts';

export const jobStageSchema = z.enum(JOB_STAGES);

/** Where a job was saved from. Matches the site registry ids from M2, plus manual and other. */
export const JOB_SOURCES = [
  'manual',
  'linkedin',
  'naukri',
  'instahyre',
  'wellfound',
  'cutshort',
  'career-page',
  'other',
] as const;
export const jobSourceSchema = z.enum(JOB_SOURCES);
export type JobSource = z.infer<typeof jobSourceSchema>;

/** Field limits; the database columns match. */
export const JOB_LIMITS = {
  title: 300,
  company: 200,
  location: 200,
  salaryText: 200,
  expText: 200,
  url: 2048,
  description: 50_000,
  notes: 20_000,
  search: 200,
} as const;

const trimmed = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();

const httpUrl = z
  .url({ protocol: /^https?$/u })
  .max(JOB_LIMITS.url)
  .describe('http or https URL of the posting');

export const jobSchema = z.object({
  id: jobIdSchema,
  source: jobSourceSchema,
  url: z.string().nullable(),
  title: z.string(),
  company: z.string(),
  location: z.string().nullable(),
  salaryText: z.string().nullable(),
  expText: z.string().nullable(),
  description: z.string().nullable(),
  notes: z.string().nullable(),
  stage: jobStageSchema,
  position: z.string(),
  appliedAt: z.iso.datetime().nullable(),
  archivedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** The job's pending reminder, if any (ADR 0017). */
  reminder: reminderSchema.nullable(),
  /** Over the free limit after a downgrade: only archive and delete are allowed (ADR 0020). */
  readOnly: z.boolean(),
});
export type Job = z.infer<typeof jobSchema>;

export const createJobInputSchema = z.object({
  title: trimmed(JOB_LIMITS.title),
  company: trimmed(JOB_LIMITS.company),
  url: httpUrl.nullable().optional(),
  source: jobSourceSchema.default('manual'),
  location: optionalText(JOB_LIMITS.location),
  salaryText: optionalText(JOB_LIMITS.salaryText),
  expText: optionalText(JOB_LIMITS.expText),
  description: optionalText(JOB_LIMITS.description),
  notes: optionalText(JOB_LIMITS.notes),
  stage: jobStageSchema.default('saved'),
});
export type CreateJobInput = z.infer<typeof createJobInputSchema>;

/** Edits to a job's details. Stage and order change only through the move endpoint. */
export const updateJobInputSchema = z
  .object({
    title: trimmed(JOB_LIMITS.title),
    company: trimmed(JOB_LIMITS.company),
    url: httpUrl.nullable(),
    location: optionalText(JOB_LIMITS.location),
    salaryText: optionalText(JOB_LIMITS.salaryText),
    expText: optionalText(JOB_LIMITS.expText),
    description: optionalText(JOB_LIMITS.description),
    notes: optionalText(JOB_LIMITS.notes),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { error: 'Nothing to update' });
export type UpdateJobInput = z.infer<typeof updateJobInputSchema>;

/**
 * Moves a job to a stage and a place in that column. The client names the card it should come
 * after (null for the top of the column); the server works out the order key (ADR 0008).
 */
export const moveJobInputSchema = z.object({
  stage: jobStageSchema,
  afterId: jobIdSchema.nullable(),
});
export type MoveJobInput = z.infer<typeof moveJobInputSchema>;

export const JOB_SORTS = ['updated-desc', 'created-desc', 'company-asc', 'board'] as const;
export const jobSortSchema = z.enum(JOB_SORTS);
export type JobSort = z.infer<typeof jobSortSchema>;

export const listJobsQuerySchema = pageQuerySchema.extend({
  stage: jobStageSchema.optional(),
  source: jobSourceSchema.optional(),
  q: z.string().trim().max(JOB_LIMITS.search).optional(),
  createdFrom: z.iso.date().optional(),
  createdTo: z.iso.date().optional(),
  sort: jobSortSchema.default('updated-desc'),
});
export type ListJobsQuery = z.infer<typeof listJobsQuerySchema>;

/** A create returns the existing job with `duplicate: true` when the URL was already saved. */
export const createJobResultSchema = z.object({ job: jobSchema, duplicate: z.boolean() });
export type CreateJobResult = z.infer<typeof createJobResultSchema>;

/**
 * Duplicate check before saving (PROMPT.md §3.3): an exact URL match, or a job at the same company
 * with a very similar title. A similar match is a warning; the user may still save.
 */
export const jobLookupQuerySchema = z
  .object({
    url: httpUrl.optional(),
    company: z.string().trim().min(1).max(JOB_LIMITS.company).optional(),
    title: z.string().trim().min(1).max(JOB_LIMITS.title).optional(),
  })
  .refine(
    (query) =>
      query.url !== undefined || (query.company !== undefined && query.title !== undefined),
    {
      error: 'Give a url, or both company and title',
    },
  );
export type JobLookupQuery = z.infer<typeof jobLookupQuerySchema>;

export const jobLookupResultSchema = z.object({
  match: z.object({ kind: z.enum(['url', 'similar']), job: jobSchema }).nullable(),
});
export type JobLookupResult = z.infer<typeof jobLookupResultSchema>;

export const jobPageSchema = pageSchema(jobSchema);
export type JobPage = z.infer<typeof jobPageSchema>;

/** Timeline entries. The payload shape depends on the type, so each type is its own variant. */
export const jobEventSchema = z.discriminatedUnion('type', [
  z.object({
    id: jobEventIdSchema,
    type: z.literal('created'),
    payload: z.object({ stage: jobStageSchema, source: jobSourceSchema }),
    createdAt: z.iso.datetime(),
  }),
  z.object({
    id: jobEventIdSchema,
    type: z.literal('stage-changed'),
    payload: z.object({ from: jobStageSchema, to: jobStageSchema }),
    createdAt: z.iso.datetime(),
  }),
  z.object({
    id: jobEventIdSchema,
    type: z.literal('edited'),
    payload: z.object({ fields: z.array(z.string()) }),
    createdAt: z.iso.datetime(),
  }),
  z.object({
    id: jobEventIdSchema,
    type: z.literal('reminder-sent'),
    payload: z.object({ dueDate: z.iso.date(), emailed: z.boolean() }),
    createdAt: z.iso.datetime(),
  }),
]);
export type JobEvent = z.infer<typeof jobEventSchema>;
export type JobEventType = JobEvent['type'];
export const jobEventListSchema = z.object({ items: z.array(jobEventSchema) });
