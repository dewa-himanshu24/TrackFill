/** Pure board logic, shared by drag and drop, the stage menu and optimistic updates. */
import { type Job, JOB_STAGES, type JobStage, orderKeyBetween } from '@trackfill/shared';

export type Columns = Record<JobStage, Job[]>;

const byPosition = (a: Job, b: Job) =>
  a.position < b.position ? -1 : a.position > b.position ? 1 : a.id < b.id ? -1 : 1;

export function groupByStage(jobs: readonly Job[]): Columns {
  const columns = Object.fromEntries(JOB_STAGES.map((stage) => [stage, [] as Job[]])) as Columns;
  for (const job of jobs) columns[job.stage].push(job);
  for (const stage of JOB_STAGES) columns[stage].sort(byPosition);
  return columns;
}

export interface Placement {
  readonly stage: JobStage;
  /** The card the moved card goes after; null for the top of the column. */
  readonly afterId: string | null;
}

/** Order keys of the cards the moved card will sit between. */
function neighbourKeys(
  column: readonly Job[],
  afterId: string | null,
): [string | null, string | null] {
  const index = afterId === null ? -1 : column.findIndex((job) => job.id === afterId);
  const before = index === -1 ? null : (column[index]?.position ?? null);
  const after = column[index + 1]?.position ?? null;
  return [before, after === before ? null : after];
}

const NOT_APPLIED: ReadonlySet<JobStage> = new Set(['saved', 'archived']);

/** The stage timestamps the server sets for this move (mirrors `transitionStage`). */
function movedTimestamps(
  job: Job,
  stage: JobStage,
  at: string,
): Pick<Job, 'appliedAt' | 'archivedAt'> {
  if (job.stage === stage) return { appliedAt: job.appliedAt, archivedAt: job.archivedAt };
  return {
    appliedAt: job.appliedAt ?? (NOT_APPLIED.has(stage) ? null : at),
    archivedAt: stage === 'archived' ? at : null,
  };
}

/**
 * Applies a move the way the server will (ADR 0008): a new order key between the neighbours,
 * plus the stage timestamps the server sets. Used for optimistic updates.
 */
export function applyMove(
  jobs: readonly Job[],
  id: string,
  placement: Placement,
  now: Date,
): Job[] {
  const moving = jobs.find((job) => job.id === id);
  if (moving === undefined) return [...jobs];
  const column = jobs
    .filter((job) => job.stage === placement.stage && job.id !== id)
    .sort(byPosition);
  const at = now.toISOString();
  const moved: Job = {
    ...moving,
    ...movedTimestamps(moving, placement.stage, at),
    stage: placement.stage,
    position: orderKeyBetween(...neighbourKeys(column, placement.afterId)),
    updatedAt: at,
  };
  return jobs.map((job) => (job.id === id ? moved : job));
}

/**
 * Where a dragged card lands. `overId` is a card or a column; `below` says whether the dragged
 * card's centre ended below the centre of the card it is over.
 */
export function placementForDrop(
  columns: Columns,
  activeId: string,
  over: { readonly id: string; readonly below: boolean },
): Placement | null {
  if ((JOB_STAGES as readonly string[]).includes(over.id)) {
    const stage = over.id as JobStage;
    const rest = columns[stage].filter((job) => job.id !== activeId);
    return { stage, afterId: rest.at(-1)?.id ?? null };
  }
  const target = Object.values(columns)
    .flat()
    .find((job) => job.id === over.id);
  if (target === undefined || target.id === activeId) return null;
  const rest = columns[target.stage].filter((job) => job.id !== activeId);
  const index = rest.findIndex((job) => job.id === target.id);
  const afterId = over.below ? target.id : (rest[index - 1]?.id ?? null);
  return { stage: target.stage, afterId };
}

/** True when the placement leaves the card exactly where it already is. */
export function isNoOp(columns: Columns, activeId: string, placement: Placement): boolean {
  const column = columns[placement.stage];
  const index = column.findIndex((job) => job.id === activeId);
  if (index === -1) return false;
  const previous = column[index - 1]?.id ?? null;
  return previous === placement.afterId;
}
