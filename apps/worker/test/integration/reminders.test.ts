/**
 * The M4 done-when, against real Postgres, Redis and BullMQ: a reminder fires once at its time,
 * even with two workers and a duplicate wake-up; cancelling or deleting the job stops it; the
 * sweep recovers lost and stuck sends.
 */
import {
  createDatabase,
  type DatabaseHandle,
  jobEvents,
  jobs,
  reminders,
  users,
} from '@trackfill/db';
import { QUEUES, REMINDER_JOBS, reminderJobOptions } from '@trackfill/shared';
import { Queue, Worker } from 'bullmq';
import { and, eq } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import type { EmailMessage } from '../../src/email/sender.ts';
import { createJobHandler } from '../../src/handler.ts';
import { createLogger } from '../../src/logger.ts';
import { createPostgresReminderStore } from '../../src/reminders/postgres-store.ts';

const sent: { message: EmailMessage; key: string }[] = [];
const clock = { now: () => new Date() };
let database: DatabaseHandle;
let queue: Queue;
let workers: Worker[];

beforeAll(() => {
  database = createDatabase(inject('databaseUrl'));
  const connection = { url: inject('redisUrl'), maxRetriesPerRequest: null };
  queue = new Queue(QUEUES.reminders, { connection });
  const store = createPostgresReminderStore(database.db);
  const logger = createLogger({ level: 'silent' });
  const handle = createJobHandler({
    process: {
      store,
      email: {
        send(message, key) {
          sent.push({ message, key });
          return Promise.resolve();
        },
      },
      emailEnabled: true,
      webOrigin: 'http://localhost:5173',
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
  // Two workers, as two worker processes in production would be.
  workers = [1, 2].map(() => new Worker(QUEUES.reminders, handle, { connection, concurrency: 5 }));
});

afterAll(async () => {
  await Promise.all(workers.map((worker) => worker.close()));
  await queue.close();
  await database.close();
});

async function reminderFor(options: {
  dueInMs: number;
  status?: 'pending' | 'sending';
  claimedAt?: Date;
  reminderEmails?: boolean;
}) {
  const userId = uuidv7();
  const jobId = uuidv7();
  const id = uuidv7();
  await database.db.insert(users).values({
    id: userId,
    name: 'Asha Rao',
    email: `${userId}@example.com`,
    reminderEmails: options.reminderEmails ?? true,
  });
  await database.db.insert(jobs).values({
    id: jobId,
    userId,
    source: 'manual',
    title: 'Backend Engineer',
    company: 'Acme',
    stage: 'saved',
    position: 'a0',
  });
  const dueAt = new Date(Date.now() + options.dueInMs);
  await database.db.insert(reminders).values({
    id,
    jobId,
    userId,
    dueDate: dueAt.toISOString().slice(0, 10),
    timeZone: 'Asia/Kolkata',
    dueAt,
    note: 'Email the recruiter',
    status: options.status ?? 'pending',
    claimedAt: options.claimedAt ?? null,
  });
  return { id, jobId, userId, dueAt };
}

const schedule = (reminder: { id: string; dueAt: Date }) =>
  queue.add(
    REMINDER_JOBS.send,
    { reminderId: reminder.id },
    reminderJobOptions(reminder.id, reminder.dueAt, new Date()),
  );

const emailsFor = (id: string) => sent.filter((email) => email.key === `reminder-${id}`);

async function row(id: string) {
  const [found] = await database.db.select().from(reminders).where(eq(reminders.id, id));
  return found;
}

async function waitForStatus(id: string, status: string, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if ((await row(id))?.status === status) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(
    `reminder ${id} never became ${status}; it is ${String((await row(id))?.status)}`,
  );
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('sending reminders', () => {
  it('sends once at its time, with two workers and a duplicate wake-up', async () => {
    const reminder = await reminderFor({ dueInMs: 1500 });
    await schedule(reminder);
    // A second wake-up for the same reminder (as after a crash and a sweep).
    await queue.add(REMINDER_JOBS.send, { reminderId: reminder.id }, { delay: 1500 });
    await waitForStatus(reminder.id, 'sent');
    await pause(1000);

    const emails = emailsFor(reminder.id);
    expect(emails).toHaveLength(1);
    expect(emails[0]?.message.subject).toBe('Follow up: Backend Engineer at Acme');
    const sentRow = await row(reminder.id);
    expect(sentRow?.sentAt?.getTime()).toBeGreaterThanOrEqual(reminder.dueAt.getTime());
    expect(sentRow?.emailSentAt).not.toBeNull();
    const events = await database.db
      .select()
      .from(jobEvents)
      .where(and(eq(jobEvents.jobId, reminder.jobId), eq(jobEvents.type, 'reminder-sent')));
    expect(events).toHaveLength(1);
  });

  it('ignores a wake-up before its time; the sweep sends it once due', async () => {
    const reminder = await reminderFor({ dueInMs: 1500 });
    await queue.add(
      REMINDER_JOBS.send,
      { reminderId: reminder.id },
      { jobId: `early-${reminder.id}` },
    );
    await pause(700);
    expect((await row(reminder.id))?.status).toBe('pending');
    expect(emailsFor(reminder.id)).toEqual([]);

    await pause(1000);
    await queue.add(REMINDER_JOBS.sweep, {});
    await waitForStatus(reminder.id, 'sent');
    expect(emailsFor(reminder.id)).toHaveLength(1);
  });

  it('does not fire after it is cancelled', async () => {
    const reminder = await reminderFor({ dueInMs: 1000 });
    await schedule(reminder);
    await database.db
      .update(reminders)
      .set({ status: 'cancelled' })
      .where(eq(reminders.id, reminder.id));
    await pause(2000);
    expect((await row(reminder.id))?.status).toBe('cancelled');
    expect(emailsFor(reminder.id)).toEqual([]);
  });

  it('does not fire after its job is deleted', async () => {
    const reminder = await reminderFor({ dueInMs: 1000 });
    await schedule(reminder);
    await database.db.delete(jobs).where(eq(jobs.id, reminder.jobId));
    await pause(2000);
    expect(await row(reminder.id)).toBeUndefined();
    expect(emailsFor(reminder.id)).toEqual([]);
  });

  it('recovers a send left stuck by a crashed worker', async () => {
    const reminder = await reminderFor({
      dueInMs: -30 * 60 * 1000,
      status: 'sending',
      claimedAt: new Date(Date.now() - 20 * 60 * 1000),
    });
    await queue.add(REMINDER_JOBS.sweep, {});
    await waitForStatus(reminder.id, 'sent');
    expect(emailsFor(reminder.id)).toHaveLength(1);
  });

  it('fires without an email when the user turned reminder emails off', async () => {
    const reminder = await reminderFor({ dueInMs: 500, reminderEmails: false });
    await schedule(reminder);
    await waitForStatus(reminder.id, 'sent');
    expect(emailsFor(reminder.id)).toEqual([]);
    expect((await row(reminder.id))?.emailSentAt).toBeNull();
  });
});
