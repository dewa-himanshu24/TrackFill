import { REMINDER_HOUR } from '@trackfill/shared';

/**
 * The UTC instant of 9:00 on a local date in a time zone (ADR 0017). `Temporal` applies the
 * zone's rules, so daylight-saving changes are handled; on a day when 9:00 is skipped or repeated,
 * the earlier valid instant is used.
 */
export function reminderDueAt(dueDate: string, timeZone: string): Date {
  const zoned = Temporal.PlainDate.from(dueDate).toZonedDateTime({
    timeZone,
    plainTime: new Temporal.PlainTime(REMINDER_HOUR),
  });
  return new Date(zoned.epochMilliseconds);
}
