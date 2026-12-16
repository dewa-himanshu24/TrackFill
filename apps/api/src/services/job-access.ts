/** The free-plan rules for jobs (ADR 0020), as pure functions over `JobAccess`. */
import { canAddActiveJob, type JobStage, PLAN_LIMITS } from '@trackfill/shared';

import { JobReadOnlyError, PlanLimitError } from '../errors.ts';
import type { JobAccess } from '../repositories/plan-queries.ts';

interface AccessJob {
  readonly id: string;
  readonly stage: JobStage;
}

/** Active jobs outside a free user's 30 most recently updated can only be archived or deleted. */
export function isReadOnly(access: JobAccess, job: AccessJob): boolean {
  return !access.pro && job.stage !== 'archived' && !access.editable.has(job.id);
}

export function assertEditable(access: JobAccess, job: AccessJob): void {
  if (isReadOnly(access, job)) {
    throw new JobReadOnlyError('Archive this job or upgrade to Pro to change it');
  }
}

/** Refuses one more active job for a free user at the limit. */
export function assertCanAddActive(access: JobAccess): void {
  if (access.pro || canAddActiveJob('free', access.activeCount)) return;
  const limit = String(PLAN_LIMITS.free.activeJobs);
  throw new PlanLimitError(
    `The free plan keeps up to ${limit} active jobs. Archive one or upgrade to Pro.`,
  );
}

/**
 * A move is allowed when it archives the job, keeps an editable job active, or brings an
 * archived job back while the user is under the limit.
 */
export function assertCanMove(access: JobAccess, job: AccessJob, to: JobStage): void {
  if (to === 'archived') return;
  if (job.stage === 'archived') {
    assertCanAddActive(access);
    return;
  }
  assertEditable(access, job);
}
