import { describe, expect, it } from 'vitest';

import { createLogger } from '../logger.ts';
import { fakeStore, reminderRow } from './fake-store.ts';
import { STUCK_AFTER_MS, sweepReminders } from './sweep.ts';
import type { DueReminder } from './store.ts';

const NOW = new Date('2026-12-20T04:00:00.000Z');

function setup(rows: Parameters<typeof fakeStore>[0]) {
  const store = fakeStore(rows);
  const queued: DueReminder[] = [];
  const deps = {
    store,
    queue: {
      add(reminder: DueReminder) {
        queued.push(reminder);
        return Promise.resolve();
      },
    },
    clock: { now: () => NOW },
    logger: createLogger({ level: 'silent' }),
  };
  return { deps, store, queued };
}

describe('sweepReminders', () => {
  it('queues overdue pending reminders and leaves future and finished ones', async () => {
    const overdue = reminderRow({ id: 'a', dueAt: new Date('2026-12-20T03:30:00Z') });
    const future = reminderRow({ id: 'b', dueAt: new Date('2026-12-21T03:30:00Z') });
    const sent = reminderRow({ id: 'c', status: 'sent', sentAt: NOW });
    const cancelled = reminderRow({ id: 'd', status: 'cancelled' });
    const { deps, queued } = setup([overdue, future, sent, cancelled]);
    expect(await sweepReminders(deps)).toEqual({ released: 0, queued: 1 });
    expect(queued).toEqual([{ id: 'a', dueAt: overdue.dueAt }]);
  });

  it('recovers a send that has been stuck for 15 minutes, and no younger one', async () => {
    const stuck = reminderRow({
      id: 'a',
      status: 'sending',
      claimedAt: new Date(NOW.getTime() - STUCK_AFTER_MS - 1000),
    });
    const busy = reminderRow({
      id: 'b',
      status: 'sending',
      claimedAt: new Date(NOW.getTime() - 60_000),
    });
    const { deps, store, queued } = setup([stuck, busy]);
    expect(await sweepReminders(deps)).toEqual({ released: 1, queued: 1 });
    expect(store.rows.get('a')?.status).toBe('pending');
    expect(store.rows.get('b')?.status).toBe('sending');
    expect(queued.map((reminder) => reminder.id)).toEqual(['a']);
  });
});
