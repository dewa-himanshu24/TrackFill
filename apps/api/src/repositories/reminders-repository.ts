/**
 * The API's access to `reminders` (ADR 0017). Every function takes the user id first and filters
 * by it (ADR 0009). The worker has its own queries, by reminder id, in apps/worker.
 */
import type { UserId } from '@trackfill/shared';
import { and, desc, eq, gte, inArray, isNull } from 'drizzle-orm';

import type { Database } from '@trackfill/db';
import { jobs, reminders, users } from '@trackfill/db';

import { type JobAccess, jobAccess } from './plan-queries.ts';

export type ReminderRow = typeof reminders.$inferSelect;
export type NewReminderRow = typeof reminders.$inferInsert;
type JobRow = typeof jobs.$inferSelect;

export interface ReminderNotificationRow {
  readonly reminder: ReminderRow;
  readonly jobTitle: string;
  readonly company: string;
}

export interface RemindersRepository {
  /** The user's job, if it exists. */
  job(userId: UserId, jobId: string): Promise<Pick<JobRow, 'id' | 'stage'> | undefined>;
  /** The user's plan and editable jobs (ADR 0020). */
  access(userId: UserId, now: Date): Promise<JobAccess>;
  timeZone(userId: UserId): Promise<string | undefined>;
  /** The job's pending or sending reminder. */
  active(userId: UserId, jobId: string): Promise<ReminderRow | undefined>;
  insert(row: NewReminderRow): Promise<ReminderRow>;
  /** Cancels a pending reminder; false if it was no longer pending. */
  cancel(userId: UserId, id: string, now: Date): Promise<boolean>;
  pending(userId: UserId): Promise<ReminderRow[]>;
  /** Moves a pending reminder to a new due time; undefined if it was no longer pending. */
  reschedule(
    userId: UserId,
    id: string,
    values: Pick<ReminderRow, 'timeZone' | 'dueAt' | 'queueJobId' | 'updatedAt'>,
  ): Promise<ReminderRow | undefined>;
  /** Sent reminders the extension has not shown, sent at or after `since` (ADR 0019). */
  unnotified(userId: UserId, since: Date): Promise<ReminderNotificationRow[]>;
  markNotified(userId: UserId, id: string, now: Date): Promise<boolean>;
}

export type RemindersUnitOfWork = <T>(
  work: (repository: RemindersRepository) => Promise<T>,
) => Promise<T>;

const ACTIVE = ['pending', 'sending'] as const;

type Executor = Pick<Database, 'select' | 'insert' | 'update'>;

const owned = (userId: UserId, id: string) =>
  and(eq(reminders.userId, userId), eq(reminders.id, id));

/** Reads that the set and cancel flows need. */
function lookups(db: Executor) {
  return {
    access: (userId: UserId, now: Date) => jobAccess(db, userId, now),

    async job(userId: UserId, jobId: string) {
      const [row] = await db
        .select({ id: jobs.id, stage: jobs.stage })
        .from(jobs)
        .where(and(eq(jobs.userId, userId), eq(jobs.id, jobId)))
        .limit(1);
      return row;
    },

    async timeZone(userId: UserId) {
      const [row] = await db
        .select({ timezone: users.timezone })
        .from(users)
        .where(and(eq(users.id, userId), isNull(users.deletedAt)))
        .limit(1);
      return row?.timezone;
    },

    async active(userId: UserId, jobId: string) {
      const [row] = await db
        .select()
        .from(reminders)
        .where(
          and(
            eq(reminders.userId, userId),
            eq(reminders.jobId, jobId),
            inArray(reminders.status, [...ACTIVE]),
          ),
        )
        .limit(1);
      return row;
    },

    pending: (userId: UserId) =>
      db
        .select()
        .from(reminders)
        .where(and(eq(reminders.userId, userId), eq(reminders.status, 'pending'))),
  } satisfies Partial<RemindersRepository>;
}

/** Status changes, each conditional on the status it starts from. */
function changes(db: Executor) {
  return {
    async insert(row: NewReminderRow) {
      const [inserted] = await db.insert(reminders).values(row).returning();
      if (inserted === undefined) throw new Error('reminder insert returned no row');
      return inserted;
    },

    async cancel(userId: UserId, id: string, now: Date) {
      const cancelled = await db
        .update(reminders)
        .set({ status: 'cancelled', updatedAt: now })
        .where(and(owned(userId, id), eq(reminders.status, 'pending')))
        .returning({ id: reminders.id });
      return cancelled.length > 0;
    },

    async reschedule(
      userId: UserId,
      id: string,
      values: Pick<ReminderRow, 'timeZone' | 'dueAt' | 'queueJobId' | 'updatedAt'>,
    ) {
      const [row] = await db
        .update(reminders)
        .set(values)
        .where(and(owned(userId, id), eq(reminders.status, 'pending')))
        .returning();
      return row;
    },
  } satisfies Partial<RemindersRepository>;
}

/** The extension's notification check (ADR 0019). */
function notifications(db: Executor) {
  return {
    unnotified: (userId: UserId, since: Date) =>
      db
        .select({ reminder: reminders, jobTitle: jobs.title, company: jobs.company })
        .from(reminders)
        .innerJoin(jobs, eq(jobs.id, reminders.jobId))
        .where(
          and(
            eq(reminders.userId, userId),
            eq(jobs.userId, userId),
            eq(reminders.status, 'sent'),
            isNull(reminders.notifiedAt),
            gte(reminders.sentAt, since),
          ),
        )
        .orderBy(desc(reminders.sentAt)),

    async markNotified(userId: UserId, id: string, now: Date) {
      const marked = await db
        .update(reminders)
        .set({ notifiedAt: now, updatedAt: now })
        .where(and(owned(userId, id), eq(reminders.status, 'sent')))
        .returning({ id: reminders.id });
      return marked.length > 0;
    },
  } satisfies Partial<RemindersRepository>;
}

function createRemindersRepository(db: Executor): RemindersRepository {
  return { ...lookups(db), ...changes(db), ...notifications(db) };
}

export function createRemindersUnitOfWork(db: Database): RemindersUnitOfWork {
  return (work) => db.transaction((tx) => work(createRemindersRepository(tx)));
}
