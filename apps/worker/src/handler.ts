/** Routes each BullMQ job of the reminders queue to its processor by name. */
import { REMINDER_JOBS } from '@trackfill/shared';
import { z } from 'zod';

import { type ProcessDependencies, processReminder } from './reminders/process-reminder.ts';
import { type SweepDependencies, sweepReminders } from './reminders/sweep.ts';

const sendData = z.object({ reminderId: z.uuid() });

/** The parts of a BullMQ job the handler reads. */
export interface QueueJob {
  readonly name: string;
  readonly data: unknown;
  /** Attempts that already failed before this one. */
  readonly attemptsMade: number;
  readonly opts: { readonly attempts?: number | undefined };
}

export function createJobHandler(deps: {
  readonly process: ProcessDependencies;
  readonly sweep: SweepDependencies;
}) {
  return async (job: QueueJob): Promise<unknown> => {
    switch (job.name) {
      case REMINDER_JOBS.send: {
        const { reminderId } = sendData.parse(job.data);
        const lastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
        return processReminder(deps.process, reminderId, lastAttempt);
      }
      case REMINDER_JOBS.sweep:
        return sweepReminders(deps.sweep);
      default:
        throw new Error(`unknown job ${job.name}`);
    }
  };
}
