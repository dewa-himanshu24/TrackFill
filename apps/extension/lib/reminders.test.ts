import type { ReminderNotification } from '@trackfill/shared';
import { describe, expect, it } from 'vitest';

import { NotConnectedError, OfflineError } from './errors.ts';
import {
  checkReminders,
  notificationId,
  notificationTarget,
  type ReminderPorts,
} from './reminders.ts';

const reminder = {
  id: '0190a000-0000-7000-a000-000000000001',
  jobId: '0190a000-0000-7000-8000-000000000001',
  jobTitle: 'Backend Engineer',
  company: 'Acme',
  note: 'Email the recruiter',
  dueAt: '2026-12-20T03:30:00.000Z',
} as ReminderNotification;

function setup(items: ReminderNotification[] | Error) {
  const shown: { id: string; title: string; message: string }[] = [];
  const marked: string[] = [];
  const ports: ReminderPorts = {
    api: {
      reminderNotifications: () =>
        items instanceof Error ? Promise.reject(items) : Promise.resolve(items),
      markReminderNotified(id) {
        marked.push(id);
        return Promise.resolve();
      },
    },
    notify(id, options) {
      shown.push({ id, ...options });
      return Promise.resolve();
    },
  };
  return { ports, shown, marked };
}

describe('checkReminders', () => {
  it('shows each fired reminder and marks it notified', async () => {
    const { ports, shown, marked } = setup([reminder, { ...reminder, id: 'b', note: null }]);
    expect(await checkReminders(ports)).toBe(2);
    expect(shown[0]).toEqual({
      id: notificationId(reminder),
      title: 'Follow up: Backend Engineer at Acme',
      message: 'Email the recruiter',
    });
    expect(shown[1]?.message).toBe('Your TrackFill reminder for today.');
    expect(marked).toEqual([reminder.id, 'b']);
  });

  it('does nothing quietly when not connected or offline', async () => {
    expect(await checkReminders(setup(new NotConnectedError('no')).ports)).toBe(0);
    expect(await checkReminders(setup(new OfflineError('down')).ports)).toBe(0);
  });

  it('does not mark a reminder whose notification failed to show', async () => {
    const { ports, marked } = setup([reminder]);
    const failing: ReminderPorts = { ...ports, notify: () => Promise.reject(new Error('blocked')) };
    await expect(checkReminders(failing)).rejects.toThrow('blocked');
    expect(marked).toEqual([]);
  });
});

describe('notificationTarget', () => {
  it('opens the job on the board for our notifications only', () => {
    expect(notificationTarget(notificationId(reminder), 'http://localhost:5173')).toBe(
      `http://localhost:5173/board?job=${reminder.jobId}`,
    );
    expect(notificationTarget('something-else', 'http://localhost:5173')).toBeUndefined();
    expect(notificationTarget('reminder:abc', 'http://localhost:5173')).toBeUndefined();
  });
});
