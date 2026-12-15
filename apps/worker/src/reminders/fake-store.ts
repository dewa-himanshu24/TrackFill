/** In-memory reminder store for unit tests (the real one is tested against Postgres). */
import type { DueReminder, ReminderContext, ReminderRow, ReminderStore } from './store.ts';

export interface FakeStore extends ReminderStore {
  readonly rows: Map<string, ReminderRow>;
  readonly contexts: Map<string, ReminderContext>;
  readonly events: { reminderId: string; emailed: boolean }[];
  sentToday: number;
}

const due = (row: ReminderRow): DueReminder => ({ id: row.id, dueAt: row.dueAt });

export function reminderRow(values: Partial<ReminderRow> = {}): ReminderRow {
  const created = new Date('2026-12-14T10:00:00.000Z');
  return {
    id: '0193f1a0-0000-7000-8000-000000000001',
    jobId: '0193f1a0-0000-7000-8000-0000000000a1',
    userId: '0193f1a0-0000-7000-9000-000000000001',
    dueDate: '2026-12-20',
    timeZone: 'Asia/Kolkata',
    dueAt: new Date('2026-12-20T03:30:00.000Z'),
    note: 'Email the recruiter',
    status: 'pending',
    claimedAt: null,
    sentAt: null,
    emailSentAt: null,
    notifiedAt: null,
    queueJobId: null,
    createdAt: created,
    updatedAt: created,
    ...values,
  };
}

export function fakeStore(rows: ReminderRow[] = []): FakeStore {
  const map = new Map(rows.map((row) => [row.id, row]));
  const patch = (id: string, values: Partial<ReminderRow>) => {
    const row = map.get(id);
    if (row !== undefined) map.set(id, { ...row, ...values });
  };
  const store: FakeStore = {
    rows: map,
    contexts: new Map(),
    events: [],
    sentToday: 0,
    claim(id, now) {
      const row = map.get(id);
      if (row?.status !== 'pending' || row.dueAt > now) return Promise.resolve(undefined);
      patch(id, { status: 'sending', claimedAt: now });
      return Promise.resolve(map.get(id));
    },
    context: (reminder) => Promise.resolve(store.contexts.get(reminder.userId)),
    emailsSentSince: () => Promise.resolve(store.sentToday),
    markSent(reminder, values) {
      patch(reminder.id, {
        status: 'sent',
        sentAt: values.sentAt,
        emailSentAt: values.emailSentAt,
      });
      store.events.push({ reminderId: reminder.id, emailed: values.emailSentAt !== null });
      return Promise.resolve();
    },
    release(id) {
      if (map.get(id)?.status === 'sending') patch(id, { status: 'pending', claimedAt: null });
      return Promise.resolve();
    },
    markFailed(id) {
      if (map.get(id)?.status === 'sending') patch(id, { status: 'failed' });
      return Promise.resolve();
    },
    overdue: (now) =>
      Promise.resolve(
        [...map.values()].filter((row) => row.status === 'pending' && row.dueAt <= now).map(due),
      ),
    releaseStuck(before) {
      const stuck = [...map.values()].filter(
        (row) => row.status === 'sending' && row.claimedAt !== null && row.claimedAt < before,
      );
      for (const row of stuck) patch(row.id, { status: 'pending', claimedAt: null });
      return Promise.resolve(stuck.map(due));
    },
  };
  return store;
}
