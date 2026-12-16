/**
 * The only code that reads or writes `jobs` and `job_events`. Every function takes the user id
 * first and filters by it, so one user can never see another user's rows (ADR 0009).
 */
import { JOB_STAGES, type JobSort, type JobStage, type UserId } from '@trackfill/shared';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  lt,
  ne,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';

import type { Database } from '@trackfill/db';
import { jobEvents, jobs, reminders } from '@trackfill/db';

import { type JobAccess, jobAccess } from './plan-queries.ts';

export type JobRow = typeof jobs.$inferSelect;
export type NewJobRow = typeof jobs.$inferInsert;
export type JobEventRow = typeof jobEvents.$inferSelect;
export type ActiveReminderRow = typeof reminders.$inferSelect;
type NewJobEventRow = typeof jobEvents.$inferInsert;
export type JobPatch = Partial<
  Pick<
    JobRow,
    | 'title'
    | 'company'
    | 'url'
    | 'urlHash'
    | 'location'
    | 'salaryText'
    | 'expText'
    | 'description'
    | 'notes'
    | 'stage'
    | 'position'
    | 'appliedAt'
    | 'archivedAt'
    | 'updatedAt'
  >
>;

/** Position after which a list page continues; the shape depends on the sort. */
export type ListCursor =
  | { readonly sort: 'updated-desc' | 'created-desc'; readonly at: Date; readonly id: string }
  | { readonly sort: 'company-asc'; readonly company: string; readonly id: string }
  | {
      readonly sort: 'board';
      readonly stageRank: number;
      readonly position: string;
      readonly id: string;
    };

export interface ListJobsFilter {
  readonly stage?: JobStage | undefined;
  readonly source?: JobRow['source'] | undefined;
  readonly search?: string | undefined;
  readonly createdFrom?: Date | undefined;
  readonly createdBefore?: Date | undefined;
  readonly sort: JobSort;
  readonly cursor?: ListCursor | undefined;
  readonly limit: number;
}

export interface JobsRepository {
  /** Serializes one user's board writes inside the current transaction (ADR 0008). */
  lockBoard(userId: UserId): Promise<void>;
  findById(userId: UserId, id: string): Promise<JobRow | undefined>;
  findByUrlHash(userId: UserId, urlHash: string): Promise<JobRow | undefined>;
  /** Up to `limit` of the user's jobs whose company contains `word`, newest first. */
  findByCompanyWord(userId: UserId, word: string, limit: number): Promise<JobRow[]>;
  /** Inserts unless the user already saved this URL; returns undefined on that conflict. */
  insertUnlessDuplicate(row: NewJobRow): Promise<JobRow | undefined>;
  update(userId: UserId, id: string, patch: JobPatch): Promise<JobRow | undefined>;
  delete(userId: UserId, id: string): Promise<boolean>;
  /** Smallest order key in a column, ignoring `excludeId`. */
  firstPosition(userId: UserId, stage: JobStage, excludeId?: string): Promise<string | null>;
  /** Smallest order key in a column that is greater than `after`, ignoring `excludeId`. */
  positionAfter(
    userId: UserId,
    stage: JobStage,
    after: string,
    excludeId: string,
  ): Promise<string | null>;
  list(userId: UserId, filter: ListJobsFilter): Promise<JobRow[]>;
  insertEvent(row: NewJobEventRow): Promise<void>;
  listEvents(userId: UserId, jobId: string): Promise<JobEventRow[]>;
  /** The pending or sending reminders of these jobs, at most one each (ADR 0017). */
  activeReminders(userId: UserId, jobIds: readonly string[]): Promise<ActiveReminderRow[]>;
  /** The user's plan and, on the free plan, which active jobs are editable (ADR 0020). */
  access(userId: UserId, now: Date): Promise<JobAccess>;
}

/** Runs `work` in one transaction with a repository bound to it. */
export type JobsUnitOfWork = <T>(work: (repository: JobsRepository) => Promise<T>) => Promise<T>;

type Executor = Pick<Database, 'select' | 'insert' | 'update' | 'delete' | 'execute'>;

const stageRank = sql<number>`array_position(${sql.raw(
  `ARRAY[${JOB_STAGES.map((stage) => `'${stage}'`).join(', ')}]::text[]`,
)}, ${jobs.stage})`;

/** Escapes LIKE wildcards so a search for "50%" matches the literal text. */
function likePattern(search: string): string {
  return `%${search.replaceAll(/[\\%_]/gu, (char) => `\\${char}`)}%`;
}

function cursorCondition(cursor: ListCursor): SQL {
  switch (cursor.sort) {
    case 'updated-desc':
      return sql`(${jobs.updatedAt}, ${jobs.id}) < (${cursor.at.toISOString()}::timestamptz, ${cursor.id}::uuid)`;
    case 'created-desc':
      return sql`(${jobs.createdAt}, ${jobs.id}) < (${cursor.at.toISOString()}::timestamptz, ${cursor.id}::uuid)`;
    case 'company-asc':
      return sql`(lower(${jobs.company}), ${jobs.id}) > (${cursor.company}, ${cursor.id}::uuid)`;
    case 'board':
      return sql`(${stageRank}, ${jobs.position}, ${jobs.id}) > (${cursor.stageRank}::int, ${cursor.position} COLLATE "C", ${cursor.id}::uuid)`;
  }
}

function orderBy(sort: JobSort): SQL[] {
  switch (sort) {
    case 'updated-desc':
      return [desc(jobs.updatedAt), desc(jobs.id)];
    case 'created-desc':
      return [desc(jobs.createdAt), desc(jobs.id)];
    case 'company-asc':
      return [sql`lower(${jobs.company}) asc`, asc(jobs.id)];
    case 'board':
      return [sql`${stageRank} asc`, asc(jobs.position), asc(jobs.id)];
  }
}

async function findOne(db: Executor, ...conditions: SQL[]): Promise<JobRow | undefined> {
  const [row] = await db
    .select()
    .from(jobs)
    .where(and(...conditions))
    .limit(1);
  return row;
}

async function smallestPosition(
  db: Executor,
  conditions: (SQL | undefined)[],
): Promise<string | null> {
  const [row] = await db
    .select({ position: jobs.position })
    .from(jobs)
    .where(and(...conditions))
    .orderBy(asc(jobs.position))
    .limit(1);
  return row?.position ?? null;
}

function listJobs(db: Executor, userId: UserId, filter: ListJobsFilter): Promise<JobRow[]> {
  const search =
    filter.search === undefined || filter.search === ''
      ? undefined
      : or(
          ilike(jobs.title, likePattern(filter.search)),
          ilike(jobs.company, likePattern(filter.search)),
        );
  const conditions: (SQL | undefined)[] = [
    eq(jobs.userId, userId),
    filter.stage === undefined ? undefined : eq(jobs.stage, filter.stage),
    filter.source === undefined ? undefined : eq(jobs.source, filter.source),
    search,
    filter.createdFrom === undefined ? undefined : gte(jobs.createdAt, filter.createdFrom),
    filter.createdBefore === undefined ? undefined : lt(jobs.createdAt, filter.createdBefore),
    filter.cursor === undefined ? undefined : cursorCondition(filter.cursor),
  ];
  return db
    .select()
    .from(jobs)
    .where(and(...conditions))
    .orderBy(...orderBy(filter.sort))
    .limit(filter.limit);
}

function findByCompanyWord(db: Executor, userId: UserId, word: string, limit: number) {
  return db
    .select()
    .from(jobs)
    .where(and(eq(jobs.userId, userId), ilike(jobs.company, likePattern(word))))
    .orderBy(desc(jobs.updatedAt), desc(jobs.id))
    .limit(limit);
}

async function activeReminders(db: Executor, userId: UserId, jobIds: readonly string[]) {
  if (jobIds.length === 0) return [];
  return db
    .select()
    .from(reminders)
    .where(
      and(
        eq(reminders.userId, userId),
        inArray(reminders.jobId, [...jobIds]),
        inArray(reminders.status, ['pending', 'sending']),
      ),
    );
}

function createJobsRepository(db: Executor): JobsRepository {
  return {
    async lockBoard(userId) {
      await db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);
    },

    findById: (userId, id) => findOne(db, eq(jobs.userId, userId), eq(jobs.id, id)),

    findByUrlHash: (userId, urlHash) =>
      findOne(db, eq(jobs.userId, userId), eq(jobs.urlHash, urlHash)),

    findByCompanyWord: (userId, word, limit) => findByCompanyWord(db, userId, word, limit),

    async insertUnlessDuplicate(row) {
      const [inserted] = await db
        .insert(jobs)
        .values(row)
        .onConflictDoNothing({ target: [jobs.userId, jobs.urlHash] })
        .returning();
      return inserted;
    },

    async update(userId, id, patch) {
      const [row] = await db
        .update(jobs)
        .set(patch)
        .where(and(eq(jobs.userId, userId), eq(jobs.id, id)))
        .returning();
      return row;
    },

    async delete(userId, id) {
      const deleted = await db
        .delete(jobs)
        .where(and(eq(jobs.userId, userId), eq(jobs.id, id)))
        .returning({ id: jobs.id });
      return deleted.length > 0;
    },

    firstPosition: (userId, stage, excludeId) =>
      smallestPosition(db, [
        eq(jobs.userId, userId),
        eq(jobs.stage, stage),
        excludeId === undefined ? undefined : ne(jobs.id, excludeId),
      ]),

    positionAfter: (userId, stage, after, excludeId) =>
      smallestPosition(db, [
        eq(jobs.userId, userId),
        eq(jobs.stage, stage),
        ne(jobs.id, excludeId),
        gt(jobs.position, after),
      ]),

    list: (userId, filter) => listJobs(db, userId, filter),

    async insertEvent(row) {
      await db.insert(jobEvents).values(row);
    },

    async listEvents(userId, jobId) {
      return db
        .select()
        .from(jobEvents)
        .where(and(eq(jobEvents.userId, userId), eq(jobEvents.jobId, jobId)))
        .orderBy(desc(jobEvents.createdAt), desc(jobEvents.id));
    },

    activeReminders: (userId, jobIds) => activeReminders(db, userId, jobIds),

    access: (userId, now) => jobAccess(db, userId, now),
  };
}

export function createJobsUnitOfWork(db: Database): JobsUnitOfWork {
  return (work) => db.transaction((tx) => work(createJobsRepository(tx)));
}
