/** In-memory reminders repository and scheduler (ADR 0017), sharing job rows with the jobs fake. */
import type { UserId } from '@trackfill/shared';

import type { ReminderScheduler } from '../reminder-scheduler.ts';
import type { JobRow } from '../repositories/jobs-repository.ts';
import type {
  NewReminderRow,
  ReminderNotificationRow,
  ReminderRow,
  RemindersRepository,
  RemindersUnitOfWork,
} from '../repositories/reminders-repository.ts';
import { fakeJobAccess, type ProPeriods } from './fake-access.ts';

const done = <T>(value: T): Promise<T> => Promise.resolve(value);

interface SchedulerCall {
  readonly kind: 'schedule' | 'unschedule';
  readonly id: string;
  readonly dueAt: string;
}

interface FakeScheduler extends ReminderScheduler {
  readonly calls: SchedulerCall[];
  /** When true, every call rejects, as if Redis were down. */
  failing: boolean;
}

function fakeScheduler(): FakeScheduler {
  const calls: SchedulerCall[] = [];
  const record = (kind: SchedulerCall['kind']) => (reminder: { id: string; dueAt: Date }) => {
    if (scheduler.failing) return Promise.reject(new Error('redis is down'));
    calls.push({ kind, id: reminder.id, dueAt: reminder.dueAt.toISOString() });
    return done(undefined);
  };
  const scheduler: FakeScheduler = {
    calls,
    failing: false,
    schedule: record('schedule'),
    unschedule: record('unschedule'),
  };
  return scheduler;
}

export interface FakeReminders {
  readonly rows: Map<string, ReminderRow>;
  readonly timeZones: Map<UserId, string>;
  readonly scheduler: FakeScheduler;
  readonly unitOfWork: RemindersUnitOfWork;
  /** Changes a row directly, as the worker would. */
  update(id: string, patch: Partial<ReminderRow>): void;
}

type Patch = (id: string, values: Partial<ReminderRow>) => ReminderRow | undefined;

function insertRow(rows: Map<string, ReminderRow>, input: NewReminderRow): ReminderRow {
  const now = new Date();
  const row: ReminderRow = {
    ...input,
    note: input.note ?? null,
    claimedAt: input.claimedAt ?? null,
    sentAt: input.sentAt ?? null,
    emailSentAt: input.emailSentAt ?? null,
    notifiedAt: input.notifiedAt ?? null,
    queueJobId: input.queueJobId ?? null,
    createdAt: input.createdAt ?? now,
    updatedAt: input.updatedAt ?? now,
  };
  rows.set(row.id, row);
  return row;
}

function unnotified(
  jobs: ReadonlyMap<string, JobRow>,
  rows: readonly ReminderRow[],
  since: Date,
): ReminderNotificationRow[] {
  return rows
    .filter(
      (row) =>
        row.status === 'sent' &&
        row.notifiedAt === null &&
        row.sentAt !== null &&
        row.sentAt >= since,
    )
    .flatMap((reminder) => {
      const job = jobs.get(reminder.jobId);
      return job === undefined ? [] : [{ reminder, jobTitle: job.title, company: job.company }];
    });
}

function fakeRepository(
  jobs: ReadonlyMap<string, JobRow>,
  rows: Map<string, ReminderRow>,
  timeZones: ReadonlyMap<UserId, string>,
  patch: Patch,
  proUntil: ProPeriods,
): RemindersRepository {
  const owned = (userId: UserId, id: string) => {
    const row = rows.get(id);
    return row?.userId === userId ? row : undefined;
  };
  const ofUser = (userId: UserId) => [...rows.values()].filter((row) => row.userId === userId);
  const isActive = (row: ReminderRow) => row.status === 'pending' || row.status === 'sending';

  return {
    job(userId, jobId) {
      const job = jobs.get(jobId);
      return done(job?.userId === userId ? job : undefined);
    },
    access: (userId, now) => done(fakeJobAccess(jobs.values(), proUntil, userId, now)),
    timeZone: (userId) => done(timeZones.get(userId)),
    active: (userId, jobId) =>
      done(ofUser(userId).find((row) => row.jobId === jobId && isActive(row))),
    insert: (input) => done(insertRow(rows, input)),
    cancel(userId, id, now) {
      if (owned(userId, id)?.status !== 'pending') return done(false);
      patch(id, { status: 'cancelled', updatedAt: now });
      return done(true);
    },
    pending: (userId) => done(ofUser(userId).filter((row) => row.status === 'pending')),
    reschedule(userId, id, values) {
      if (owned(userId, id)?.status !== 'pending') return done(undefined);
      return done(patch(id, values));
    },
    unnotified: (userId, since) => done(unnotified(jobs, ofUser(userId), since)),
    markNotified(userId, id, now) {
      if (owned(userId, id)?.status !== 'sent') return done(false);
      patch(id, { notifiedAt: now });
      return done(true);
    },
  };
}

export function fakeReminders(
  jobs: ReadonlyMap<string, JobRow>,
  rows: Map<string, ReminderRow>,
  proUntil: ProPeriods = new Map(),
): FakeReminders {
  const timeZones = new Map<UserId, string>();
  const patch: Patch = (id, values) => {
    const row = rows.get(id);
    if (row === undefined) return undefined;
    const updated = { ...row, ...values };
    rows.set(id, updated);
    return updated;
  };
  const repository = fakeRepository(jobs, rows, timeZones, patch, proUntil);
  return {
    rows,
    timeZones,
    scheduler: fakeScheduler(),
    unitOfWork: (work) => work(repository),
    update: (id, values) => {
      patch(id, values);
    },
  };
}
