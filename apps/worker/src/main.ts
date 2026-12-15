/**
 * The worker process (ADR 0017): one BullMQ worker on the reminders queue, sending reminders and
 * running the sweep every 5 minutes. Stateless; it can be killed at any time.
 */
import { createDatabase } from '@trackfill/db';
import { QUEUES, REMINDER_JOBS, reminderJobOptions } from '@trackfill/shared';
import { Queue, Worker } from 'bullmq';
import { v7 as uuidv7 } from 'uuid';

import { createMailpitSender } from './email/mailpit.ts';
import { createResendSender } from './email/resend.ts';
import type { EmailSender } from './email/sender.ts';
import { loadWorkerEnv, type WorkerEnv } from './env.ts';
import { createJobHandler } from './handler.ts';
import { createLogger } from './logger.ts';
import { createPostgresReminderStore } from './reminders/postgres-store.ts';

const SWEEP_EVERY_MS = 5 * 60 * 1000;
const clock = { now: () => new Date() };

function createEmailSender(env: WorkerEnv): EmailSender {
  const fetchFn = (input: string, init: RequestInit) => fetch(input, init);
  if (env.EMAIL_DRIVER === 'resend' && env.RESEND_API_KEY !== undefined) {
    return createResendSender({ apiKey: env.RESEND_API_KEY, from: env.EMAIL_FROM, fetch: fetchFn });
  }
  return createMailpitSender({ url: env.MAILPIT_URL, from: env.EMAIL_FROM, fetch: fetchFn });
}

const env = loadWorkerEnv(process.env);
const logger = createLogger({ level: env.LOG_LEVEL });
// BullMQ workers need blocking commands that never give up (maxRetriesPerRequest: null).
const connection = { url: env.REDIS_URL, maxRetriesPerRequest: null };
const database = createDatabase(env.DATABASE_URL);
const store = createPostgresReminderStore(database.db);
const queue = new Queue(QUEUES.reminders, { connection });

const handle = createJobHandler({
  process: {
    store,
    email: createEmailSender(env),
    emailEnabled: env.EMAIL_ENABLED,
    webOrigin: env.WEB_ORIGIN,
    clock,
    generateId: () => uuidv7(),
    logger,
  },
  sweep: {
    store,
    queue: {
      async add(reminder) {
        await queue.add(
          REMINDER_JOBS.send,
          { reminderId: reminder.id },
          reminderJobOptions(reminder.id, reminder.dueAt, clock.now()),
        );
      },
    },
    clock,
    logger,
  },
});

await queue.upsertJobScheduler(
  REMINDER_JOBS.sweep,
  { every: SWEEP_EVERY_MS },
  { name: REMINDER_JOBS.sweep },
);
const worker = new Worker(QUEUES.reminders, handle, { connection, concurrency: 5 });
worker.on('failed', (job, error) => {
  logger.warn({ jobName: job?.name, attempts: job?.attemptsMade, err: error }, 'job failed');
});
worker.on('error', (error) => {
  logger.error({ err: error }, 'worker error');
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, (received) => {
    logger.info({ signal: received }, 'shutting down');
    void (async () => {
      await worker.close();
      await queue.close();
      await database.close();
    })();
  });
}

logger.info({ emailDriver: env.EMAIL_DRIVER, emailEnabled: env.EMAIL_ENABLED }, 'worker ready');
