/**
 * Messages between the extension's own pages, content scripts and the background service worker.
 * Validated on arrival like any other boundary.
 */
import { jobSchema, jobSourceSchema, jobStageSchema } from '@trackfill/shared';
import { z } from 'zod';

const fieldsSchema = z.object({
  title: z.string().optional(),
  company: z.string().optional(),
  location: z.string().optional(),
  salaryText: z.string().optional(),
  expText: z.string().optional(),
  description: z.string().optional(),
  url: z.string().optional(),
});

export const requestSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('access-token'), force: z.boolean() }),
  z.object({ type: z.literal('flush-queue') }),
  z.object({ type: z.literal('disconnect') }),
  z.object({
    type: z.literal('save-from-page'),
    fields: fieldsSchema,
    source: jobSourceSchema,
    /** Save even though a similar job exists (the user clicked "Save anyway"). */
    force: z.boolean(),
    /** 'applied' when the user saves from the "Applied?" prompt. */
    stage: jobStageSchema.optional(),
  }),
  z.object({ type: z.literal('mark-applied'), jobId: z.string() }),
  /** Fill the form on a tab: the popup names the tab; the in-page button means its own tab. */
  z.object({ type: z.literal('fill-form'), tabId: z.int().optional() }),
]);
export type ExtensionRequest = z.infer<typeof requestSchema>;

const failureReasonSchema = z.enum([
  'not-connected',
  'no-consent',
  'offline',
  'invalid',
  'plan-limit',
  'failed',
]);
export type FailureReason = z.infer<typeof failureReasonSchema>;

const failure = z.object({ kind: z.literal('error'), reason: failureReasonSchema });

export const tokenReplySchema = z.union([
  z.object({ kind: z.literal('token'), token: z.string() }),
  failure,
]);

export const pageSaveReplySchema = z.union([
  z.object({ kind: z.enum(['saved', 'exact', 'similar']), job: jobSchema }),
  z.object({ kind: z.literal('queued') }),
  failure,
]);
export type PageSaveReply = z.infer<typeof pageSaveReplySchema>;

export type MarkAppliedReply =
  | { readonly kind: 'applied'; readonly job: z.infer<typeof jobSchema> }
  | { readonly kind: 'error'; readonly reason: FailureReason };

export const fillReplySchema = z.union([
  z.object({
    kind: z.literal('filled'),
    filled: z.int(),
    fillable: z.int(),
    /** Origins of frames on the page the extension may not fill yet; asking needs a click. */
    blocked: z.array(z.string()),
  }),
  /** Pages autofill never touches: LinkedIn (PROMPT.md §1) and browser pages. */
  z.object({ kind: z.literal('unsupported') }),
  failure,
]);
export type FillReply = z.infer<typeof fillReplySchema>;
