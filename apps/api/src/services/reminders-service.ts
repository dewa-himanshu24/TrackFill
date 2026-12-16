/**
 * Follow-up reminders (PROMPT.md §3.6, ADR 0017). The row is the source of truth; the scheduler
 * only wakes the worker. Queuing happens after the transaction commits, and a queuing failure is
 * logged, not returned: the worker's sweep queues any overdue pending reminder.
 */
import {
  jobIdSchema,
  type Reminder,
  reminderJobId,
  type SetReminderInput,
  setReminderInputSchema,
  type UserId,
} from '@trackfill/shared';

import type { Clock } from '../clock.ts';
import { ConflictError, NotFoundError, ValidationError } from '../errors.ts';
import type { IdGenerator } from '../ids.ts';
import type { ReminderScheduler, ScheduledReminder } from '../reminder-scheduler.ts';
import { reminderDueAt } from '../reminder-time.ts';
import type {
  ReminderRow,
  RemindersRepository,
  RemindersUnitOfWork,
} from '../repositories/reminders-repository.ts';
import { assertEditable } from './job-access.ts';
import { toReminderDto } from './reminder-dto.ts';

export interface RemindersServiceDependencies {
  readonly unitOfWork: RemindersUnitOfWork;
  readonly scheduler: ReminderScheduler;
  readonly clock: Clock;
  readonly generateId: IdGenerator;
  readonly logger: { warn(details: object, message: string): void };
}

type Deps = RemindersServiceDependencies;

/** How long the extension keeps offering a fired reminder as a notification (ADR 0019). */
const NOTIFY_WITHIN_MS = 7 * 24 * 3600 * 1000;

async function queue(
  deps: Deps,
  action: 'schedule' | 'unschedule',
  reminder: ScheduledReminder,
): Promise<void> {
  try {
    await deps.scheduler[action](reminder);
  } catch (error) {
    // The sweep repairs a missing job; a stale one finds the row changed and does nothing.
    deps.logger.warn({ err: error, reminderId: reminder.id, action }, 'could not queue reminder');
  }
}

async function requireJob(repository: RemindersRepository, userId: UserId, jobId: string) {
  const job = await repository.job(userId, jobId);
  if (job === undefined) throw new NotFoundError('Job not found');
  return job;
}

/** Cancels the job's pending reminder; refuses one that the worker is sending right now. */
async function cancelActive(
  repository: RemindersRepository,
  userId: UserId,
  jobId: string,
  now: Date,
): Promise<ReminderRow | undefined> {
  const active = await repository.active(userId, jobId);
  if (active === undefined) return undefined;
  if (active.status === 'sending' || !(await repository.cancel(userId, active.id, now))) {
    throw new ConflictError('This reminder is being sent right now; try again in a minute');
  }
  return active;
}

function dueAtFor(deps: Deps, dueDate: string, timeZone: string): Date {
  const dueAt = reminderDueAt(dueDate, timeZone);
  if (dueAt.getTime() <= deps.clock.now().getTime()) {
    throw new ValidationError([
      { path: 'body.dueDate', message: '9:00 on that day has already passed; choose a later date' },
    ]);
  }
  return dueAt;
}

async function setReminder(
  deps: Deps,
  userId: UserId,
  jobId: string,
  input: SetReminderInput,
): Promise<Reminder> {
  const { dueDate, note } = setReminderInputSchema.parse(input);
  const { previous, row } = await deps.unitOfWork(async (repository) => {
    const job = await requireJob(repository, userId, jobId);
    // Setting a reminder changes the job; cancelling one is always allowed (ADR 0020).
    assertEditable(await repository.access(userId, deps.clock.now()), job);
    const timeZone = (await repository.timeZone(userId)) ?? 'Asia/Kolkata';
    const dueAt = dueAtFor(deps, dueDate, timeZone);
    const now = deps.clock.now();
    const cancelled = await cancelActive(repository, userId, jobId, now);
    const id = deps.generateId();
    const inserted = await repository.insert({
      id,
      jobId,
      userId,
      dueDate,
      timeZone,
      dueAt,
      note,
      status: 'pending',
      queueJobId: reminderJobId(id, dueAt),
      createdAt: now,
      updatedAt: now,
    });
    return { previous: cancelled, row: inserted };
  });
  if (previous !== undefined) await queue(deps, 'unschedule', previous);
  await queue(deps, 'schedule', row);
  return toReminderDto(row);
}

async function clearReminder(deps: Deps, userId: UserId, jobId: string): Promise<void> {
  const cancelled = await deps.unitOfWork(async (repository) => {
    await requireJob(repository, userId, jobId);
    return cancelActive(repository, userId, jobId, deps.clock.now());
  });
  if (cancelled !== undefined) await queue(deps, 'unschedule', cancelled);
}

/** Moves every pending reminder to 9:00 on its date in the user's new time zone. */
async function changeTimeZone(deps: Deps, userId: UserId, timeZone: string): Promise<void> {
  const moved = await deps.unitOfWork(async (repository) => {
    const now = deps.clock.now();
    const changes: { before: ReminderRow; after: ReminderRow }[] = [];
    for (const before of await repository.pending(userId)) {
      const dueAt = reminderDueAt(before.dueDate, timeZone);
      const after = await repository.reschedule(userId, before.id, {
        timeZone,
        dueAt,
        queueJobId: reminderJobId(before.id, dueAt),
        updatedAt: now,
      });
      if (after !== undefined) changes.push({ before, after });
    }
    return changes;
  });
  for (const { before, after } of moved) {
    await queue(deps, 'unschedule', before);
    await queue(deps, 'schedule', after);
  }
}

async function notifications(deps: Deps, userId: UserId) {
  const since = new Date(deps.clock.now().getTime() - NOTIFY_WITHIN_MS);
  const rows = await deps.unitOfWork((repository) => repository.unnotified(userId, since));
  return {
    items: rows.map(({ reminder, jobTitle, company }) => ({
      id: reminder.id,
      jobId: jobIdSchema.parse(reminder.jobId),
      jobTitle,
      company,
      note: reminder.note,
      dueAt: reminder.dueAt.toISOString(),
    })),
  };
}

async function markNotified(deps: Deps, userId: UserId, id: string): Promise<void> {
  const marked = await deps.unitOfWork((repository) =>
    repository.markNotified(userId, id, deps.clock.now()),
  );
  if (!marked) throw new NotFoundError('Reminder not found');
}

export function createRemindersService(deps: RemindersServiceDependencies) {
  return {
    set: (userId: UserId, jobId: string, input: SetReminderInput) =>
      setReminder(deps, userId, jobId, input),
    clear: (userId: UserId, jobId: string) => clearReminder(deps, userId, jobId),
    changeTimeZone: (userId: UserId, timeZone: string) => changeTimeZone(deps, userId, timeZone),
    notifications: (userId: UserId) => notifications(deps, userId),
    markNotified: (userId: UserId, id: string) => markNotified(deps, userId, id),
  };
}

export type RemindersService = ReturnType<typeof createRemindersService>;
