/**
 * Follow-up reminders (PROMPT.md §3.6, ADR 0017): one pending reminder per job, a date and an
 * optional note, sent at 9:00 in the user's time zone by the worker.
 */
import { z } from 'zod';

import { jobIdSchema } from './ids.ts';

export const REMINDER_STATUSES = ['pending', 'sending', 'sent', 'cancelled', 'failed'] as const;
export type ReminderStatus = (typeof REMINDER_STATUSES)[number];

export const REMINDER_LIMITS = {
  note: 200,
  /** Reminder emails per user per calendar day (UTC), the paid-API quota (PROMPT.md §0.1). */
  emailsPerDay: 20,
} as const;

/** Local hour at which reminders fire. */
export const REMINDER_HOUR = 9;

/** BullMQ queue and job names (apps/worker/CLAUDE.md: never inline strings). */
export const QUEUES = { reminders: 'reminders' } as const;
export const REMINDER_JOBS = { send: 'send-reminder', sweep: 'sweep-reminders' } as const;

/** Data of a send job: only the id; the worker reads everything else from the row. */
export interface SendReminderData {
  readonly reminderId: string;
}

/**
 * Retries for sending a reminder (ADR 0018): 6 attempts, exponential backoff from 30 seconds with
 * 20 % jitter (30 s, 1, 2, 4 and 8 minutes, so the last attempt is about 15 minutes after the first).
 */
export const REMINDER_RETRY = {
  attempts: 6,
  backoff: { type: 'exponential', delay: 30_000, jitter: 0.2 },
} as const;

const ALLOWED: Readonly<Record<ReminderStatus, readonly ReminderStatus[]>> = {
  pending: ['sending', 'cancelled'],
  // Back to pending when a send is retried or recovered by the sweep.
  sending: ['sent', 'failed', 'pending'],
  sent: [],
  cancelled: [],
  failed: [],
};

export function canTransitionReminder(from: ReminderStatus, to: ReminderStatus): boolean {
  return ALLOWED[from].includes(to);
}

/**
 * The queue job id for a reminder at a due time. A new date gives a new id, so a job queued for
 * the old date can never send the new reminder. BullMQ ids may not contain ':'.
 */
export function reminderJobId(reminderId: string, dueAt: Date): string {
  return `${reminderId}-${String(dueAt.getTime())}`;
}

/**
 * BullMQ options for a reminder's send job, used by the API and by the worker's sweep. Plain data,
 * so this package needs no BullMQ import.
 */
export function reminderJobOptions(reminderId: string, dueAt: Date, now: Date) {
  return {
    jobId: reminderJobId(reminderId, dueAt),
    delay: Math.max(0, dueAt.getTime() - now.getTime()),
    attempts: REMINDER_RETRY.attempts,
    backoff: { ...REMINDER_RETRY.backoff },
    removeOnComplete: { age: 7 * 24 * 3600 },
    removeOnFail: { age: 30 * 24 * 3600 },
  };
}

/** The web app's link to a job: the board with its drawer open. */
export function jobLink(webOrigin: string, jobId: string): string {
  return `${webOrigin}/board?job=${encodeURIComponent(jobId)}`;
}

/**
 * Whether `zone` is an IANA time zone this runtime knows. Asks `Intl` to use it rather than
 * searching `Intl.supportedValuesOf`, which lists canonical names only (`Asia/Calcutta`, not
 * `Asia/Kolkata`).
 */
export function isValidTimeZone(zone: string): boolean {
  if (zone === '') return false;
  try {
    return Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone !== '';
  } catch {
    return false;
  }
}

export const timeZoneSchema = z
  .string()
  .refine(isValidTimeZone, { error: 'Choose a time zone from the list' });

export const reminderSchema = z.object({
  id: z.uuid(),
  jobId: jobIdSchema,
  dueDate: z.iso.date(),
  timeZone: z.string(),
  dueAt: z.iso.datetime(),
  note: z.string().nullable(),
  status: z.enum(REMINDER_STATUSES),
  sentAt: z.iso.datetime().nullable(),
});
export type Reminder = z.infer<typeof reminderSchema>;

export const setReminderInputSchema = z.object({
  dueDate: z.iso.date().describe('Local date (YYYY-MM-DD); the reminder fires at 9:00 on it'),
  note: z
    .string()
    .trim()
    .max(REMINDER_LIMITS.note)
    .nullish()
    .transform((note) => (note === undefined || note === null || note === '' ? null : note)),
});
export type SetReminderInput = z.input<typeof setReminderInputSchema>;

/** A fired reminder the extension has not shown yet (ADR 0019). */
export const reminderNotificationSchema = z.object({
  id: z.uuid(),
  jobId: jobIdSchema,
  jobTitle: z.string(),
  company: z.string(),
  note: z.string().nullable(),
  dueAt: z.iso.datetime(),
});
export type ReminderNotification = z.infer<typeof reminderNotificationSchema>;
export const reminderNotificationListSchema = z.object({
  items: z.array(reminderNotificationSchema),
});

/** PATCH /api/v1/me. `timezoneSource: 'browser'` only applies if the user never chose a zone. */
export const updateMeInputSchema = z
  .object({
    timezone: timeZoneSchema.optional(),
    timezoneSource: z.enum(['browser', 'user']).default('user'),
    reminderEmails: z.boolean().optional(),
  })
  .refine((input) => input.timezone !== undefined || input.reminderEmails !== undefined, {
    error: 'Nothing to update',
  });
export type UpdateMeInput = z.input<typeof updateMeInputSchema>;
