/**
 * Sends one reminder (ADR 0017, 0018). The claim makes it at-most-once across workers and retries;
 * the email's idempotency key covers a crash between sending and recording. A reminder always
 * fires (so the Chrome notification shows) even when its email is skipped or undeliverable.
 */
import { jobLink, REMINDER_LIMITS } from '@trackfill/shared';
import type { Logger } from 'pino';

import { type EmailSender, PermanentEmailError, TemporaryEmailError } from '../email/sender.ts';
import { reminderEmail } from '../email/templates.ts';
import type { ReminderContext, ReminderRow, ReminderStore } from './store.ts';

export interface ProcessDependencies {
  readonly store: ReminderStore;
  readonly email: EmailSender;
  /** The global kill switch (`EMAIL_ENABLED`). */
  readonly emailEnabled: boolean;
  readonly webOrigin: string;
  readonly clock: { now(): Date };
  readonly generateId: () => string;
  readonly logger: Pick<Logger, 'info' | 'warn'>;
}

export type ProcessOutcome = 'skipped' | 'sent' | 'sent-without-email';

type SkipReason = 'kill-switch' | 'user-deleted' | 'user-setting' | 'quota';

function startOfUtcDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

async function skipReason(
  deps: ProcessDependencies,
  reminder: ReminderRow,
  context: ReminderContext | undefined,
): Promise<SkipReason | undefined> {
  if (!deps.emailEnabled) return 'kill-switch';
  if (context === undefined) return 'user-deleted';
  if (!context.reminderEmails) return 'user-setting';
  const sentToday = await deps.store.emailsSentSince(
    reminder.userId,
    startOfUtcDay(deps.clock.now()),
  );
  return sentToday >= REMINDER_LIMITS.emailsPerDay ? 'quota' : undefined;
}

function isGivingUp(error: unknown, lastAttempt: boolean): boolean {
  return (
    error instanceof PermanentEmailError || (error instanceof TemporaryEmailError && lastAttempt)
  );
}

/** Sends the email unless something rules it out; true when an email went out. */
async function deliver(
  deps: ProcessDependencies,
  reminder: ReminderRow,
  lastAttempt: boolean,
): Promise<boolean> {
  const context = await deps.store.context(reminder);
  const reason = await skipReason(deps, reminder, context);
  if (reason !== undefined || context === undefined) {
    deps.logger.info(
      { reminderId: reminder.id, reason, metric: 'reminder_email_skipped' },
      'reminder fired without an email',
    );
    return false;
  }
  const message = reminderEmail({
    to: context.email,
    name: context.name,
    jobTitle: context.jobTitle,
    company: context.company,
    note: reminder.note,
    dueDate: reminder.dueDate,
    jobUrl: jobLink(deps.webOrigin, reminder.jobId),
    settingsUrl: `${deps.webOrigin}/profile`,
  });
  try {
    await deps.email.send(message, `reminder-${reminder.id}`);
    return true;
  } catch (error) {
    if (!isGivingUp(error, lastAttempt)) throw error;
    deps.logger.warn(
      { reminderId: reminder.id, err: error, metric: 'reminder_email_failed' },
      'reminder email could not be delivered; the reminder fires without it',
    );
    return false;
  }
}

export async function processReminder(
  deps: ProcessDependencies,
  reminderId: string,
  lastAttempt: boolean,
): Promise<ProcessOutcome> {
  const reminder = await deps.store.claim(reminderId, deps.clock.now());
  if (reminder === undefined) return 'skipped';
  try {
    const emailed = await deliver(deps, reminder, lastAttempt);
    const now = deps.clock.now();
    await deps.store.markSent(reminder, {
      sentAt: now,
      emailSentAt: emailed ? now : null,
      eventId: deps.generateId(),
    });
    return emailed ? 'sent' : 'sent-without-email';
  } catch (error) {
    if (lastAttempt) {
      await deps.store.markFailed(reminder.id, deps.clock.now());
      deps.logger.warn(
        { reminderId: reminder.id, err: error, metric: 'reminder_failed' },
        'reminder failed after the last attempt',
      );
    } else {
      await deps.store.release(reminder.id, deps.clock.now());
    }
    throw error;
  }
}
