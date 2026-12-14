/**
 * Job stages and the rules for moving between them (PROMPT.md §3.4).
 *
 * The kanban lets the user drag a card to any column, including backwards to fix a mistake,
 * so every change between two different stages is allowed. What the machine pins down is the
 * side effects of each move, so they live in one tested place instead of in each caller.
 */
export const JOB_STAGES = [
  'saved',
  'applied',
  'assessment',
  'interview',
  'offer',
  'rejected',
  'archived',
] as const;

export type JobStage = (typeof JOB_STAGES)[number];

/** Stages that mean the user has applied. Reaching one sets `appliedAt` if it is still empty. */
const APPLIED_OR_LATER: ReadonlySet<JobStage> = new Set([
  'applied',
  'assessment',
  'interview',
  'offer',
  'rejected',
]);

export interface StageTimestamps {
  readonly appliedAt: Date | null;
  readonly archivedAt: Date | null;
}

export type StageTransition =
  | { readonly ok: true; readonly timestamps: StageTimestamps }
  | { readonly ok: false; readonly reason: 'same-stage' };

/**
 * Works out the timestamps after moving a job from `from` to `to` at time `now`.
 * - `appliedAt` is set the first time the job reaches an applied-or-later stage and is kept after
 *   that, even if the job moves back to Saved, because the user did apply on that date.
 * - `archivedAt` is set on entering Archived and cleared on leaving it.
 */
export function transitionStage(
  from: JobStage,
  to: JobStage,
  current: StageTimestamps,
  now: Date,
): StageTransition {
  if (from === to) return { ok: false, reason: 'same-stage' };
  const appliedAt = current.appliedAt ?? (APPLIED_OR_LATER.has(to) ? now : null);
  const archivedAt = to === 'archived' ? now : null;
  return { ok: true, timestamps: { appliedAt, archivedAt } };
}

/** Timestamps for a job created directly in `stage`. */
export function initialStageTimestamps(stage: JobStage, now: Date): StageTimestamps {
  return {
    appliedAt: APPLIED_OR_LATER.has(stage) ? now : null,
    archivedAt: stage === 'archived' ? now : null,
  };
}
