/** In-memory stand-ins for the API's ports, for unit tests that run without Docker. */
import { JOB_STAGES, type UserId, userIdSchema } from '@trackfill/shared';

import type { AppDependencies } from '../app.ts';
import type { AuthPort } from '../auth/auth.ts';
import type { Clock } from '../clock.ts';
import { createEventBus, type EventBus } from '../events.ts';
import type { IdempotencyStore } from '../idempotency.ts';
import type {
  JobEventRow,
  JobRow,
  JobsRepository,
  JobsUnitOfWork,
  ListJobsFilter,
  NewJobRow,
} from '../repositories/jobs-repository.ts';
import type { UserRow, UsersRepository } from '../repositories/users-repository.ts';
import { createLogger } from '../logger.ts';
import { createJobsService, type JobsService } from '../services/jobs-service.ts';

export const silentLogger = createLogger({ level: 'silent', service: 'api-test' });

function fakeClock(start = new Date('2026-12-14T10:00:00.000Z')): Clock & {
  advance(ms: number): void;
} {
  let current = start.getTime();
  return {
    now: () => new Date(current),
    advance(ms) {
      current += ms;
    },
  };
}

/** Ids that are valid UUIDv7-shaped strings and sort in creation order. */
export function sequentialIds(): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `0193f1a0-0000-7000-8000-${next.toString(16).padStart(12, '0')}`;
  };
}

export function userId(n: number): UserId {
  return userIdSchema.parse(`0193f1a0-0000-7000-9000-${n.toString(16).padStart(12, '0')}`);
}

const byteCompare = (a: string, b: string) => Buffer.compare(Buffer.from(a), Buffer.from(b));

function compareRows(sort: ListJobsFilter['sort'], a: JobRow, b: JobRow): number {
  switch (sort) {
    case 'updated-desc':
      return b.updatedAt.getTime() - a.updatedAt.getTime() || b.id.localeCompare(a.id);
    case 'created-desc':
      return b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id);
    case 'company-asc':
      return (
        a.company.toLowerCase().localeCompare(b.company.toLowerCase()) || a.id.localeCompare(b.id)
      );
    case 'board':
      return (
        JOB_STAGES.indexOf(a.stage) - JOB_STAGES.indexOf(b.stage) ||
        byteCompare(a.position, b.position) ||
        a.id.localeCompare(b.id)
      );
  }
}

function afterCursor(filter: ListJobsFilter, row: JobRow): boolean {
  const cursor = filter.cursor;
  if (cursor === undefined) return true;
  const anchor: JobRow = {
    ...row,
    id: cursor.id,
    ...(cursor.sort === 'updated-desc' ? { updatedAt: cursor.at } : {}),
    ...(cursor.sort === 'created-desc' ? { createdAt: cursor.at } : {}),
    ...(cursor.sort === 'company-asc' ? { company: cursor.company } : {}),
    ...(cursor.sort === 'board'
      ? { stage: JOB_STAGES[cursor.stageRank - 1] ?? 'saved', position: cursor.position }
      : {}),
  };
  return compareRows(filter.sort, anchor, row) < 0;
}

interface FakeJobsStore {
  readonly jobs: Map<string, JobRow>;
  readonly events: JobEventRow[];
  readonly unitOfWork: JobsUnitOfWork;
}

const done = <T>(value: T): Promise<T> => Promise.resolve(value);

function fakeList(rows: Iterable<JobRow>, userId: UserId, filter: ListJobsFilter): JobRow[] {
  const search = filter.search?.toLowerCase();
  return [...rows]
    .filter((row) => row.userId === userId)
    .filter((row) => filter.stage === undefined || row.stage === filter.stage)
    .filter((row) => filter.source === undefined || row.source === filter.source)
    .filter(
      (row) => search === undefined || `${row.title} ${row.company}`.toLowerCase().includes(search),
    )
    .filter((row) => filter.createdFrom === undefined || row.createdAt >= filter.createdFrom)
    .filter((row) => filter.createdBefore === undefined || row.createdAt < filter.createdBefore)
    .filter((row) => afterCursor(filter, row))
    .sort((a, b) => compareRows(filter.sort, a, b))
    .slice(0, filter.limit);
}

function newJobRow(input: NewJobRow): JobRow {
  const now = new Date();
  return {
    url: null,
    urlHash: null,
    location: null,
    salaryText: null,
    expText: null,
    description: null,
    notes: null,
    appliedAt: null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    ...definedEntries(input),
  } as JobRow;
}

function definedEntries<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as Partial<T>;
}

function fakeJobsStore(): FakeJobsStore {
  const jobs = new Map<string, JobRow>();
  const events: JobEventRow[] = [];
  const owned = (userId: UserId, id: string) => {
    const row = jobs.get(id);
    return row?.userId === userId ? row : undefined;
  };
  const positions = (userId: UserId, stage: string, excludeId?: string) =>
    [...jobs.values()]
      .filter((row) => row.userId === userId && row.stage === stage && row.id !== excludeId)
      .map((row) => row.position)
      .sort(byteCompare);
  const hasUrl = (userId: string, urlHash: string | null | undefined) =>
    (urlHash ?? null) !== null &&
    [...jobs.values()].some((row) => row.userId === userId && row.urlHash === urlHash);

  const repository: JobsRepository = {
    lockBoard: () => done(undefined),
    findById: (userId, id) => done(owned(userId, id)),
    findByUrlHash: (userId, urlHash) =>
      done([...jobs.values()].find((row) => row.userId === userId && row.urlHash === urlHash)),
    insertUnlessDuplicate(input) {
      if (hasUrl(input.userId, input.urlHash)) return done(undefined);
      const row = newJobRow(input);
      jobs.set(row.id, row);
      return done(row);
    },
    update(userId, id, patch) {
      const row = owned(userId, id);
      if (row === undefined) return done(undefined);
      const updated = { ...row, ...patch };
      jobs.set(id, updated);
      return done(updated);
    },
    delete: (userId, id) => done(owned(userId, id) !== undefined && jobs.delete(id)),
    firstPosition: (userId, stage, excludeId) =>
      done(positions(userId, stage, excludeId)[0] ?? null),
    positionAfter: (userId, stage, after, excludeId) =>
      done(positions(userId, stage, excludeId).find((key) => byteCompare(key, after) > 0) ?? null),
    list: (userId, filter) => done(fakeList(jobs.values(), userId, filter)),
    insertEvent(row) {
      events.push({ createdAt: new Date(), ...row } as JobEventRow);
      return done(undefined);
    },
    listEvents: (userId, jobId) =>
      done(
        events
          .filter((row) => row.userId === userId && row.jobId === jobId)
          .sort(
            (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id),
          ),
      ),
  };

  return { jobs, events, unitOfWork: (work) => work(repository) };
}

function fakeIdempotencyStore(): IdempotencyStore & { entries: Map<string, string> } {
  const entries = new Map<string, string>();
  const PENDING = '__pending__';
  return {
    entries,
    reserve(key) {
      const value = entries.get(key);
      if (value === undefined) {
        entries.set(key, PENDING);
        return done({ status: 'new' });
      }
      return done(value === PENDING ? { status: 'pending' } : { status: 'done', value });
    },
    complete(key, value) {
      entries.set(key, value);
      return done(undefined);
    },
    release(key) {
      entries.delete(key);
      return done(undefined);
    },
  };
}

/** Auth that trusts a `test-user` cookie holding a user id. */
const fakeAuth: AuthPort = {
  handle: () => done(new Response(JSON.stringify({ ok: true }), { status: 200 })),
  getUserId(headers) {
    const match = /(?:^|;\s*)test-user=([^;]+)/u.exec(headers.get('cookie') ?? '');
    return done(match?.[1] === undefined ? null : userIdSchema.parse(match[1]));
  },
};

export function fakeUsers(rows: UserRow[] = []): UsersRepository {
  return { findById: (id) => done(rows.find((row) => row.id === id)) };
}

export interface TestHarness {
  readonly store: FakeJobsStore;
  readonly idempotency: ReturnType<typeof fakeIdempotencyStore>;
  readonly clock: ReturnType<typeof fakeClock>;
  readonly events: EventBus;
  readonly jobs: JobsService;
}

export function createHarness(): TestHarness {
  const store = fakeJobsStore();
  const idempotency = fakeIdempotencyStore();
  const clock = fakeClock();
  const events = createEventBus(silentLogger);
  const jobs = createJobsService({
    unitOfWork: store.unitOfWork,
    idempotency,
    events,
    clock,
    generateId: sequentialIds(),
  });
  return { store, idempotency, clock, events, jobs };
}

export function fakeAppDependencies(overrides: Partial<AppDependencies> = {}): AppDependencies {
  return {
    logger: silentLogger,
    config: { webOrigin: 'http://localhost:5173', serveDocs: true, googleSignIn: false },
    readiness: { database: () => done(undefined), redis: () => done(undefined) },
    auth: fakeAuth,
    jobs: createHarness().jobs,
    users: fakeUsers(),
    ...overrides,
  };
}
