import { createHash } from 'node:crypto';

import {
  type CreateJobInput,
  initialStageTimestamps,
  type Job,
  type JobEvent,
  type JobLookupQuery,
  type JobLookupResult,
  jobEventSchema,
  jobIdSchema,
  type JobPage,
  type ListJobsQuery,
  type MoveJobInput,
  normalizeJobUrl,
  orderKeyBetween,
  transitionStage,
  type UpdateJobInput,
  type UserId,
} from '@trackfill/shared';

import type { Clock } from '../clock.ts';
import { ConflictError, NotFoundError, ValidationError } from '../errors.ts';
import type { EventBus } from '../events.ts';
import type { IdempotencyStore } from '../idempotency.ts';
import type { IdGenerator } from '../ids.ts';
import type {
  ActiveReminderRow,
  JobPatch,
  JobRow,
  JobsRepository,
  JobsUnitOfWork,
} from '../repositories/jobs-repository.ts';
import { decodeCursor, encodeCursor } from './job-cursor.ts';
import { companySearchWord, isSimilarJob } from './job-similarity.ts';
import type { JobAccess } from '../repositories/plan-queries.ts';
import { assertCanAddActive, assertCanMove, assertEditable, isReadOnly } from './job-access.ts';
import { toReminderDto } from './reminder-dto.ts';

export interface JobsServiceDependencies {
  readonly unitOfWork: JobsUnitOfWork;
  readonly idempotency: IdempotencyStore;
  readonly events: EventBus;
  readonly clock: Clock;
  readonly generateId: IdGenerator;
}

export interface CreateJobOutcome {
  readonly job: Job;
  /** True when the user had already saved this URL; `job` is the existing one. */
  readonly duplicate: boolean;
}

/** Fields whose edits appear on the timeline; notes are edited too often to be useful there. */
const TIMELINE_FIELDS = [
  'title',
  'company',
  'url',
  'location',
  'salaryText',
  'expText',
  'description',
] as const;

export function hashJobUrl(url: string): string {
  return createHash('sha256').update(normalizeJobUrl(url)).digest('hex');
}

function toJobDto(row: JobRow, reminder: ActiveReminderRow | undefined, access: JobAccess): Job {
  return {
    id: jobIdSchema.parse(row.id),
    source: row.source,
    url: row.url,
    title: row.title,
    company: row.company,
    location: row.location,
    salaryText: row.salaryText,
    expText: row.expText,
    description: row.description,
    notes: row.notes,
    stage: row.stage,
    position: row.position,
    appliedAt: row.appliedAt?.toISOString() ?? null,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    reminder: reminder === undefined ? null : toReminderDto(reminder),
    readOnly: isReadOnly(access, row),
  };
}

/** Job responses with each job's active reminder and plan access, read in one transaction. */
async function withReminders(
  repository: JobsRepository,
  userId: UserId,
  rows: readonly JobRow[],
  now: Date,
): Promise<Job[]> {
  const reminders = await repository.activeReminders(
    userId,
    rows.map((row) => row.id),
  );
  const access = await repository.access(userId, now);
  const byJob = new Map(reminders.map((reminder) => [reminder.jobId, reminder]));
  return rows.map((row) => toJobDto(row, byJob.get(row.id), access));
}

async function withReminder(repository: JobsRepository, userId: UserId, row: JobRow, now: Date) {
  const [job] = await withReminders(repository, userId, [row], now);
  if (job === undefined) throw new NotFoundError('Job not found');
  return job;
}

/** Drops keys whose value is undefined, so a patch only touches the fields the client sent. */
function definedOnly<T extends object>(value: T): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };
}

/** The UTC instant at which a calendar date (YYYY-MM-DD) starts. */
function startOfUtcDay(date: string, addDays = 0): Date {
  const result = new Date(`${date}T00:00:00.000Z`);
  result.setUTCDate(result.getUTCDate() + addDays);
  return result;
}

async function requireJob(repository: JobsRepository, userId: UserId, id: string) {
  const job = await repository.findById(userId, id);
  if (job === undefined) throw new NotFoundError('Job not found');
  return job;
}

type Deps = JobsServiceDependencies;

/** Column values for a new job that come straight from the input. */
function newJobValues(input: CreateJobInput, now: Date) {
  const timestamps = initialStageTimestamps(input.stage, now);
  return {
    source: input.source,
    url: input.url ?? null,
    title: input.title,
    company: input.company,
    location: input.location ?? null,
    salaryText: input.salaryText ?? null,
    expText: input.expText ?? null,
    description: input.description ?? null,
    notes: input.notes ?? null,
    stage: input.stage,
    appliedAt: timestamps.appliedAt,
    archivedAt: timestamps.archivedAt,
    createdAt: now,
    updatedAt: now,
  };
}

async function insertJob(
  deps: Deps,
  userId: UserId,
  input: CreateJobInput,
): Promise<CreateJobOutcome> {
  return deps.unitOfWork(async (repository) => {
    await repository.lockBoard(userId);
    const urlHash = input.url === undefined || input.url === null ? null : hashJobUrl(input.url);
    if (urlHash !== null) {
      const existing = await repository.findByUrlHash(userId, urlHash);
      if (existing !== undefined) {
        const job = await withReminder(repository, userId, existing, deps.clock.now());
        return { job, duplicate: true };
      }
    }

    const now = deps.clock.now();
    if (input.stage !== 'archived') assertCanAddActive(await repository.access(userId, now));
    const first = await repository.firstPosition(userId, input.stage);
    const row = await repository.insertUnlessDuplicate({
      ...newJobValues(input, now),
      id: deps.generateId(),
      userId,
      urlHash,
      position: orderKeyBetween(null, first),
    });
    if (row === undefined) throw new ConflictError('This job was saved at the same moment');

    await repository.insertEvent({
      id: deps.generateId(),
      jobId: row.id,
      userId,
      type: 'created',
      payload: { stage: row.stage, source: row.source },
      createdAt: now,
    });
    return { job: await withReminder(repository, userId, row, now), duplicate: false };
  });
}

/**
 * Creates a job at the top of its column. Saving a URL the user already saved returns the
 * existing job. With an idempotency key, a retried request returns the first result.
 */
async function createJob(
  deps: Deps,
  userId: UserId,
  input: CreateJobInput,
  idempotencyKey?: string,
): Promise<CreateJobOutcome> {
  if (idempotencyKey === undefined) return insertJob(deps, userId, input);

  const key = `create-job:${userId}:${idempotencyKey}`;
  const reservation = await deps.idempotency.reserve(key);
  if (reservation.status === 'pending') {
    throw new ConflictError('A request with this Idempotency-Key is still in progress');
  }
  if (reservation.status === 'done') {
    return { job: await getJob(deps, userId, reservation.value), duplicate: false };
  }
  try {
    const outcome = await insertJob(deps, userId, input);
    await deps.idempotency.complete(key, outcome.job.id);
    return outcome;
  } catch (error) {
    await deps.idempotency.release(key);
    throw error;
  }
}

async function getJob(deps: Deps, userId: UserId, id: string): Promise<Job> {
  return deps.unitOfWork(async (repository) =>
    withReminder(repository, userId, await requireJob(repository, userId, id), deps.clock.now()),
  );
}

async function listJobs(deps: Deps, userId: UserId, query: ListJobsQuery): Promise<JobPage> {
  return deps.unitOfWork(async (repository) => {
    const rows = await repository.list(userId, {
      stage: query.stage,
      source: query.source,
      search: query.q,
      createdFrom: query.createdFrom === undefined ? undefined : startOfUtcDay(query.createdFrom),
      createdBefore: query.createdTo === undefined ? undefined : startOfUtcDay(query.createdTo, 1),
      sort: query.sort,
      cursor: query.cursor === undefined ? undefined : decodeCursor(query.cursor, query.sort),
      limit: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: await withReminders(repository, userId, page, deps.clock.now()),
      nextCursor:
        rows.length > query.limit && last !== undefined ? encodeCursor(query.sort, last) : null,
    };
  });
}

async function updateJob(
  deps: Deps,
  userId: UserId,
  id: string,
  input: UpdateJobInput,
): Promise<Job> {
  return deps.unitOfWork(async (repository) => {
    const current = await requireJob(repository, userId, id);
    const now = deps.clock.now();
    assertEditable(await repository.access(userId, now), current);
    const patch: JobPatch = { ...definedOnly(input), updatedAt: now };
    if (input.url !== undefined) {
      patch.urlHash = input.url === null ? null : hashJobUrl(input.url);
      if (patch.urlHash !== null && patch.urlHash !== current.urlHash) {
        const other = await repository.findByUrlHash(userId, patch.urlHash);
        if (other !== undefined) throw new ConflictError('Another saved job has this URL');
      }
    }

    const changed = TIMELINE_FIELDS.filter(
      (field) => input[field] !== undefined && input[field] !== current[field],
    );
    const row = await repository.update(userId, id, patch);
    if (row === undefined) throw new NotFoundError('Job not found');
    if (changed.length > 0) {
      await repository.insertEvent({
        id: deps.generateId(),
        jobId: id,
        userId,
        type: 'edited',
        payload: { fields: changed },
        createdAt: now,
      });
    }
    return withReminder(repository, userId, row, now);
  });
}

/** The order key for a card placed directly after `afterId` (or at the top) in a column. */
async function positionFor(
  repository: JobsRepository,
  userId: UserId,
  id: string,
  input: MoveJobInput,
): Promise<string> {
  if (input.afterId === id) {
    throw new ValidationError([{ path: 'body.afterId', message: 'A job cannot follow itself' }]);
  }
  if (input.afterId === null) {
    return orderKeyBetween(null, await repository.firstPosition(userId, input.stage, id));
  }
  const after = await repository.findById(userId, input.afterId);
  if (after?.stage !== input.stage) {
    throw new ValidationError([
      { path: 'body.afterId', message: 'afterId must be a job in the target stage' },
    ]);
  }
  const next = await repository.positionAfter(userId, input.stage, after.position, id);
  return orderKeyBetween(after.position, next);
}

/** Moves a job to a stage, directly after `afterId` (or to the top of the column). */
async function moveJob(deps: Deps, userId: UserId, id: string, input: MoveJobInput): Promise<Job> {
  const { row, from, job } = await deps.unitOfWork(async (repository) => {
    await repository.lockBoard(userId);
    const current = await requireJob(repository, userId, id);
    const now = deps.clock.now();
    assertCanMove(await repository.access(userId, now), current, input.stage);
    const patch: JobPatch = {
      position: await positionFor(repository, userId, id, input),
      updatedAt: now,
    };
    const transition = transitionStage(current.stage, input.stage, current, now);
    if (transition.ok) {
      patch.stage = input.stage;
      patch.appliedAt = transition.timestamps.appliedAt;
      patch.archivedAt = transition.timestamps.archivedAt;
      await repository.insertEvent({
        id: deps.generateId(),
        jobId: id,
        userId,
        type: 'stage-changed',
        payload: { from: current.stage, to: input.stage },
        createdAt: now,
      });
    }
    const updated = await repository.update(userId, id, patch);
    if (updated === undefined) throw new NotFoundError('Job not found');
    return {
      row: updated,
      from: current.stage,
      job: await withReminder(repository, userId, updated, now),
    };
  });

  if (from !== row.stage) {
    deps.events.publish({
      type: 'job.stageChanged',
      userId,
      jobId: jobIdSchema.parse(row.id),
      from,
      to: row.stage,
      at: row.updatedAt,
    });
  }
  return job;
}

async function removeJob(deps: Deps, userId: UserId, id: string): Promise<void> {
  const deleted = await deps.unitOfWork((repository) => repository.delete(userId, id));
  if (!deleted) throw new NotFoundError('Job not found');
}

async function jobTimeline(deps: Deps, userId: UserId, id: string): Promise<JobEvent[]> {
  return deps.unitOfWork(async (repository) => {
    await requireJob(repository, userId, id);
    const rows = await repository.listEvents(userId, id);
    return rows.map((row) =>
      jobEventSchema.parse({
        id: row.id,
        type: row.type,
        payload: row.payload,
        createdAt: row.createdAt.toISOString(),
      }),
    );
  });
}

/** How many same-company jobs to compare titles against. */
const SIMILAR_CANDIDATES = 50;

/** Duplicate check before saving: an exact URL match first, then a similar job (PROMPT.md §3.3). */
async function lookupJob(
  deps: Deps,
  userId: UserId,
  query: JobLookupQuery,
): Promise<JobLookupResult> {
  return deps.unitOfWork(async (repository) => {
    if (query.url !== undefined) {
      const exact = await repository.findByUrlHash(userId, hashJobUrl(query.url));
      if (exact !== undefined) {
        const job = await withReminder(repository, userId, exact, deps.clock.now());
        return { match: { kind: 'url', job } };
      }
    }
    const { company, title } = query;
    const word = company === undefined ? undefined : companySearchWord(company);
    if (company === undefined || title === undefined || word === undefined) return { match: null };
    const candidates = await repository.findByCompanyWord(userId, word, SIMILAR_CANDIDATES);
    const similar = candidates.find((row) => isSimilarJob(row, { company, title }));
    if (similar === undefined) return { match: null };
    const job = await withReminder(repository, userId, similar, deps.clock.now());
    return { match: { kind: 'similar', job } };
  });
}

export function createJobsService(deps: JobsServiceDependencies) {
  return {
    create: (userId: UserId, input: CreateJobInput, idempotencyKey?: string) =>
      createJob(deps, userId, input, idempotencyKey),
    get: (userId: UserId, id: string) => getJob(deps, userId, id),
    list: (userId: UserId, query: ListJobsQuery) => listJobs(deps, userId, query),
    update: (userId: UserId, id: string, input: UpdateJobInput) =>
      updateJob(deps, userId, id, input),
    move: (userId: UserId, id: string, input: MoveJobInput) => moveJob(deps, userId, id, input),
    remove: (userId: UserId, id: string) => removeJob(deps, userId, id),
    timeline: (userId: UserId, id: string) => jobTimeline(deps, userId, id),
    lookup: (userId: UserId, query: JobLookupQuery) => lookupJob(deps, userId, query),
  };
}

export type JobsService = ReturnType<typeof createJobsService>;
