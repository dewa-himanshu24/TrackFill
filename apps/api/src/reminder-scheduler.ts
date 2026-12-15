/**
 * Queues reminders for the worker (ADR 0017). Services depend on the `ReminderScheduler` port; this
 * file is the only API code that imports BullMQ.
 */
import {
  QUEUES,
  REMINDER_JOBS,
  REMINDER_RETRY,
  reminderJobId,
  type SendReminderData,
} from '@trackfill/shared';
import { Queue } from 'bullmq';

import type { Clock } from './clock.ts';

export interface ScheduledReminder {
  readonly id: string;
  readonly dueAt: Date;
}

export interface ReminderScheduler {
  /** Queues a delayed job that wakes the worker at `dueAt`. Queuing the same reminder twice is a no-op. */
  schedule(reminder: ScheduledReminder): Promise<void>;
  /** Removes the delayed job, if it is still waiting. */
  unschedule(reminder: ScheduledReminder): Promise<void>;
}

export interface BullReminderScheduler extends ReminderScheduler {
  close(): Promise<void>;
}

export function createBullReminderScheduler(redisUrl: string, clock: Clock): BullReminderScheduler {
  const queue = new Queue<SendReminderData>(QUEUES.reminders, {
    connection: { url: redisUrl, maxRetriesPerRequest: 2 },
  });
  return {
    async schedule(reminder) {
      await queue.add(
        REMINDER_JOBS.send,
        { reminderId: reminder.id },
        {
          jobId: reminderJobId(reminder.id, reminder.dueAt),
          delay: Math.max(0, reminder.dueAt.getTime() - clock.now().getTime()),
          attempts: REMINDER_RETRY.attempts,
          backoff: { ...REMINDER_RETRY.backoff },
          removeOnComplete: { age: 7 * 24 * 3600 },
          removeOnFail: { age: 30 * 24 * 3600 },
        },
      );
    },
    async unschedule(reminder) {
      await queue.remove(reminderJobId(reminder.id, reminder.dueAt));
    },
    close: () => queue.close(),
  };
}
