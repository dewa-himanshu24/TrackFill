/** The plan rules of `plan-queries.ts` over in-memory rows (ADR 0020). */
import { PLAN_LIMITS, type UserId } from '@trackfill/shared';

import type { JobRow } from '../repositories/jobs-repository.ts';
import type { JobAccess } from '../repositories/plan-queries.ts';

/** Paid periods per user, standing in for `subscriptions.current_period_end`. */
export type ProPeriods = Map<UserId, Date>;

export function fakeJobAccess(
  jobs: Iterable<JobRow>,
  proUntil: ProPeriods,
  userId: UserId,
  now: Date,
): JobAccess {
  const end = proUntil.get(userId);
  if (end !== undefined && end > now) return { pro: true };
  const active = [...jobs]
    .filter((row) => row.userId === userId && row.stage !== 'archived')
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || b.id.localeCompare(a.id));
  return {
    pro: false,
    activeCount: active.length,
    editable: new Set(active.slice(0, PLAN_LIMITS.free.activeJobs ?? 0).map((row) => row.id)),
  };
}
