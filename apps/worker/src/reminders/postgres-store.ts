/** The reminder store on Postgres (ADR 0017); integration-tested in apps/api/test/integration. */
import { type Database, jobEvents, jobs, reminders, users } from '@trackfill/db';
import { and, asc, count, eq, gte, isNull, lt, lte } from 'drizzle-orm';

import type { ReminderStore } from './store.ts';

const due = { id: reminders.id, dueAt: reminders.dueAt };

function transitions(db: Database) {
  const fromSending = (id: string) => and(eq(reminders.id, id), eq(reminders.status, 'sending'));
  return {
    async claim(id: string, now: Date) {
      const [row] = await db
        .update(reminders)
        .set({ status: 'sending', claimedAt: now, updatedAt: now })
        .where(
          and(eq(reminders.id, id), eq(reminders.status, 'pending'), lte(reminders.dueAt, now)),
        )
        .returning();
      return row;
    },

    async release(id: string, now: Date) {
      await db
        .update(reminders)
        .set({ status: 'pending', claimedAt: null, updatedAt: now })
        .where(fromSending(id));
    },

    async markFailed(id: string, now: Date) {
      await db.update(reminders).set({ status: 'failed', updatedAt: now }).where(fromSending(id));
    },

    releaseStuck: (before: Date, now: Date) =>
      db
        .update(reminders)
        .set({ status: 'pending', claimedAt: null, updatedAt: now })
        .where(and(eq(reminders.status, 'sending'), lt(reminders.claimedAt, before)))
        .returning(due),
  } satisfies Partial<ReminderStore>;
}

function reads(db: Database) {
  return {
    async context(reminder) {
      const [row] = await db
        .select({
          email: users.email,
          name: users.name,
          reminderEmails: users.reminderEmails,
          jobTitle: jobs.title,
          company: jobs.company,
        })
        .from(users)
        .innerJoin(jobs, and(eq(jobs.id, reminder.jobId), eq(jobs.userId, users.id)))
        .where(and(eq(users.id, reminder.userId), isNull(users.deletedAt)))
        .limit(1);
      return row;
    },

    async emailsSentSince(userId, since) {
      const [row] = await db
        .select({ sent: count() })
        .from(reminders)
        .where(and(eq(reminders.userId, userId), gte(reminders.emailSentAt, since)));
      return row?.sent ?? 0;
    },

    overdue: (now, limit) =>
      db
        .select(due)
        .from(reminders)
        .where(and(eq(reminders.status, 'pending'), lte(reminders.dueAt, now)))
        .orderBy(asc(reminders.dueAt))
        .limit(limit),
  } satisfies Partial<ReminderStore>;
}

export function createPostgresReminderStore(db: Database): ReminderStore {
  return {
    ...transitions(db),
    ...reads(db),

    async markSent(reminder, values) {
      await db.transaction(async (tx) => {
        const [sent] = await tx
          .update(reminders)
          .set({
            status: 'sent',
            sentAt: values.sentAt,
            emailSentAt: values.emailSentAt,
            updatedAt: values.sentAt,
          })
          .where(and(eq(reminders.id, reminder.id), eq(reminders.status, 'sending')))
          .returning({ id: reminders.id });
        if (sent === undefined) return;
        await tx.insert(jobEvents).values({
          id: values.eventId,
          jobId: reminder.jobId,
          userId: reminder.userId,
          type: 'reminder-sent',
          payload: { dueDate: reminder.dueDate, emailed: values.emailSentAt !== null },
          createdAt: values.sentAt,
        });
      });
    },
  };
}
