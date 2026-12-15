/**
 * Chrome notifications for reminders (ADR 0019). The service worker polls every 15 minutes and on
 * startup; each fired reminder is shown once, then marked notified on the server. Stateless: the
 * notification id carries the job id, so a click needs no stored state.
 */
import { jobLink, type ReminderNotification } from '@trackfill/shared';

import { NoConsentError, NotConnectedError, OfflineError } from './errors.ts';

export const REMINDER_ALARM = 'check-reminders';
export const REMINDER_CHECK_MINUTES = 15;
const PREFIX = 'reminder:';

export interface ReminderPorts {
  readonly api: {
    reminderNotifications(): Promise<ReminderNotification[]>;
    markReminderNotified(reminderId: string): Promise<void>;
  };
  readonly notify: (
    id: string,
    options: { readonly title: string; readonly message: string },
  ) => Promise<void>;
}

export function notificationId(reminder: Pick<ReminderNotification, 'id' | 'jobId'>): string {
  return `${PREFIX}${reminder.id}:${reminder.jobId}`;
}

/** The page to open for a clicked notification, or undefined if it isn't one of ours. */
export function notificationTarget(id: string, webOrigin: string): string | undefined {
  if (!id.startsWith(PREFIX)) return undefined;
  const jobId = id.slice(PREFIX.length).split(':')[1];
  return jobId === undefined || jobId === '' ? undefined : jobLink(webOrigin, jobId);
}

function isQuietFailure(error: unknown): boolean {
  return (
    error instanceof NotConnectedError ||
    error instanceof NoConsentError ||
    error instanceof OfflineError
  );
}

/** Shows every fired reminder not shown yet; returns how many were shown. */
export async function checkReminders(ports: ReminderPorts): Promise<number> {
  let reminders: ReminderNotification[];
  try {
    reminders = await ports.api.reminderNotifications();
  } catch (error) {
    // Not connected, no consent or offline: try again at the next check.
    if (isQuietFailure(error)) return 0;
    throw error;
  }
  let shown = 0;
  for (const reminder of reminders) {
    await ports.notify(notificationId(reminder), {
      title: `Follow up: ${reminder.jobTitle} at ${reminder.company}`,
      message: reminder.note ?? 'Your TrackFill reminder for today.',
    });
    shown += 1;
    // If this fails the notification shows again next time, which beats never showing it.
    await ports.api.markReminderNotified(reminder.id).catch(() => undefined);
  }
  return shown;
}
