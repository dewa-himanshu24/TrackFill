/**
 * Queues reminders for the worker (ADR 0017). Services depend on the `ReminderScheduler` port; this
 * file is the only API code that imports BullMQ.
 */
import {
  QUEUES,
  REMINDER_JOBS,
  reminderJobId,
  reminderJobOptions,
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
        reminderJobOptions(reminder.id, reminder.dueAt, clock.now()),
      );
    },
    async unschedule(reminder) {
      await queue.remove(reminderJobId(reminder.id, reminder.dueAt));
    },
    close: () => queue.close(),
  };
}
