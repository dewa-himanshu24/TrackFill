/**
 * Every 5 minutes (ADR 0017): returns sends stuck in `sending` for 15 minutes to `pending`, then
 * queues every overdue pending reminder. Queuing is idempotent (the job id is fixed per reminder
 * and due time), so a reminder whose job is still waiting is not queued twice.
 */
import type { Logger } from 'pino';

import type { DueReminder, ReminderStore } from './store.ts';

export const STUCK_AFTER_MS = 15 * 60 * 1000;
const BATCH = 500;

export interface SweepDependencies {
  readonly store: ReminderStore;
  readonly queue: { add(reminder: DueReminder): Promise<void> };
  readonly clock: { now(): Date };
  readonly logger: Pick<Logger, 'info'>;
}

export async function sweepReminders(
  deps: SweepDependencies,
): Promise<{ released: number; queued: number }> {
  const now = deps.clock.now();
  const released = await deps.store.releaseStuck(new Date(now.getTime() - STUCK_AFTER_MS), now);
  const overdue = await deps.store.overdue(now, BATCH);
  for (const reminder of overdue) await deps.queue.add(reminder);
  if (released.length > 0 || overdue.length > 0) {
    deps.logger.info(
      { released: released.length, queued: overdue.length, metric: 'reminder_sweep' },
      'swept reminders',
    );
  }
  return { released: released.length, queued: overdue.length };
}
