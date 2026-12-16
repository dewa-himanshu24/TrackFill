import { type Problem, PROBLEM_TYPES } from '@trackfill/shared';

/** The extension isn't connected to an account (no tokens, or they were revoked). */
export class NotConnectedError extends Error {
  override name = 'NotConnectedError';
}

/** The user hasn't accepted the data notice, so nothing may be sent (PROMPT.md §5.4). */
export class NoConsentError extends Error {
  override name = 'NoConsentError';
}

/** The API couldn't be reached, or is temporarily failing: worth queueing and retrying. */
export class OfflineError extends Error {
  override name = 'OfflineError';
}

/** The API answered with an error that retrying won't fix. */
export class ApiError extends Error {
  override name = 'ApiError';
  readonly status: number;
  readonly problem: Problem | undefined;

  constructor(status: number, problem: Problem | undefined) {
    super(problem?.detail ?? problem?.title ?? `HTTP ${String(status)}`);
    this.status = status;
    this.problem = problem;
  }
}

/** The free plan's active-job limit (ADR 0020); upgrading or archiving gets past it. */
export function isPlanLimit(error: unknown): boolean {
  return error instanceof ApiError && error.problem?.type === PROBLEM_TYPES.planLimit;
}

/** Server states that a later retry may get past. */
export function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}
