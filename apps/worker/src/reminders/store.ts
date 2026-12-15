/**
 * What the worker reads and writes for reminders (ADR 0017). Every change is conditional on the
 * status it starts from, so concurrent workers and retries cannot send a reminder twice.
 */
import type { reminders } from '@trackfill/db';

export type ReminderRow = typeof reminders.$inferSelect;

export interface ReminderContext {
  readonly email: string;
  readonly name: string;
  readonly reminderEmails: boolean;
  readonly jobTitle: string;
  readonly company: string;
}

export interface DueReminder {
  readonly id: string;
  readonly dueAt: Date;
}

export interface ReminderStore {
  /** pending → sending, if still pending and due; undefined when another run got it first. */
  claim(id: string, now: Date): Promise<ReminderRow | undefined>;
  /** The user and job behind a claimed reminder; undefined if the user was deleted. */
  context(reminder: ReminderRow): Promise<ReminderContext | undefined>;
  /** Reminder emails sent to the user since `since` (the daily quota). */
  emailsSentSince(userId: string, since: Date): Promise<number>;
  /** sending → sent, and a `reminder-sent` timeline event, in one transaction. */
  markSent(
    reminder: ReminderRow,
    values: { readonly sentAt: Date; readonly emailSentAt: Date | null; readonly eventId: string },
  ): Promise<void>;
  /** sending → pending, so a retry can claim it again. */
  release(id: string, now: Date): Promise<void>;
  /** sending → failed, after the last attempt. */
  markFailed(id: string, now: Date): Promise<void>;
  /** Pending reminders whose time has come. */
  overdue(now: Date, limit: number): Promise<DueReminder[]>;
  /** sending → pending for sends claimed before `before` (a worker died mid-send). */
  releaseStuck(before: Date, now: Date): Promise<DueReminder[]>;
}
