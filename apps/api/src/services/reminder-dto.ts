import { jobIdSchema, type Reminder } from '@trackfill/shared';

import type { ReminderRow } from '../repositories/reminders-repository.ts';

export function toReminderDto(row: ReminderRow): Reminder {
  return {
    id: row.id,
    jobId: jobIdSchema.parse(row.jobId),
    dueDate: row.dueDate,
    timeZone: row.timeZone,
    dueAt: row.dueAt.toISOString(),
    note: row.note,
    status: row.status,
    sentAt: row.sentAt?.toISOString() ?? null,
  };
}
