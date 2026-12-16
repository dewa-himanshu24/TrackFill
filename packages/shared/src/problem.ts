import { z } from 'zod';

/** RFC 9457 problem details, as every API error is returned. */
export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.int(),
  detail: z.string().optional(),
  instance: z.string().optional(),
  requestId: z.string().optional(),
  /** Field-level validation errors, present on 400 responses. */
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
});
export type Problem = z.infer<typeof problemSchema>;

/** Stable problem `type` values; clients branch on these, never on `title` or `detail`. */
export const PROBLEM_TYPES = {
  validation: 'https://trackfill.app/problems/validation',
  unauthenticated: 'https://trackfill.app/problems/unauthenticated',
  forbidden: 'https://trackfill.app/problems/forbidden',
  notFound: 'https://trackfill.app/problems/not-found',
  conflict: 'https://trackfill.app/problems/conflict',
  rateLimited: 'https://trackfill.app/problems/rate-limited',
  /** A free-plan limit was reached (ADR 0020). */
  planLimit: 'https://trackfill.app/problems/plan-limit',
  /** The job is over the free limit after a downgrade; archive or upgrade to edit it. */
  jobReadOnly: 'https://trackfill.app/problems/job-read-only',
  internal: 'https://trackfill.app/problems/internal',
} as const;
export type ProblemType = (typeof PROBLEM_TYPES)[keyof typeof PROBLEM_TYPES];
