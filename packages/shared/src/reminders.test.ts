import { describe, expect, it } from 'vitest';

import {
  canTransitionReminder,
  jobLink,
  reminderJobOptions,
  isValidTimeZone,
  reminderJobId,
  setReminderInputSchema,
  updateMeInputSchema,
} from './reminders.ts';

describe('reminder status machine', () => {
  it.each([
    ['pending', 'sending'],
    ['pending', 'cancelled'],
    ['sending', 'sent'],
    ['sending', 'failed'],
    ['sending', 'pending'],
  ] as const)('allows %s → %s', (from, to) => {
    expect(canTransitionReminder(from, to)).toBe(true);
  });

  it.each([
    ['sent', 'pending'],
    ['cancelled', 'pending'],
    ['failed', 'sending'],
    ['pending', 'sent'],
    ['sending', 'cancelled'],
  ] as const)('rejects %s → %s', (from, to) => {
    expect(canTransitionReminder(from, to)).toBe(false);
  });
});

describe('setReminderInputSchema', () => {
  it('accepts a date and an optional note', () => {
    expect(setReminderInputSchema.parse({ dueDate: '2027-01-15' })).toEqual({
      dueDate: '2027-01-15',
      note: null,
    });
    expect(setReminderInputSchema.parse({ dueDate: '2027-01-15', note: ' Call ' }).note).toBe(
      'Call',
    );
  });

  it('rejects a malformed or impossible date and a long note', () => {
    expect(setReminderInputSchema.safeParse({ dueDate: '15/01/2027' }).success).toBe(false);
    expect(setReminderInputSchema.safeParse({ dueDate: '2027-02-30' }).success).toBe(false);
    expect(
      setReminderInputSchema.safeParse({ dueDate: '2027-01-15', note: 'x'.repeat(201) }).success,
    ).toBe(false);
  });

  it('turns an empty note into no note', () => {
    expect(setReminderInputSchema.parse({ dueDate: '2027-01-15', note: '  ' }).note).toBeNull();
  });
});

describe('time zones', () => {
  it('knows IANA zones and rejects anything else', () => {
    expect(isValidTimeZone('Asia/Kolkata')).toBe(true);
    expect(isValidTimeZone('America/New_York')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });

  it('validates the account update', () => {
    expect(updateMeInputSchema.safeParse({ timezone: 'Europe/Paris' }).success).toBe(true);
    expect(updateMeInputSchema.safeParse({ timezone: 'Nowhere' }).success).toBe(false);
    expect(updateMeInputSchema.safeParse({ reminderEmails: false }).success).toBe(true);
    expect(updateMeInputSchema.safeParse({}).success).toBe(false);
  });
});

describe('reminderJobId', () => {
  it('changes with the due time, so a rescheduled reminder gets a new queue job', () => {
    const id = '0190c3a0-0000-7000-8000-000000000001';
    const first = reminderJobId(id, new Date('2027-01-15T03:30:00Z'));
    const second = reminderJobId(id, new Date('2027-01-16T03:30:00Z'));
    expect(first).not.toBe(second);
    expect(first).not.toContain(':');
  });
});

describe('reminderJobOptions', () => {
  it('delays the job until the due time and never negatively', () => {
    const id = '0190c3a0-0000-7000-8000-000000000001';
    const due = new Date('2027-01-15T03:30:00Z');
    expect(reminderJobOptions(id, due, new Date('2027-01-15T03:00:00Z'))).toMatchObject({
      jobId: reminderJobId(id, due),
      delay: 30 * 60 * 1000,
      attempts: 6,
    });
    expect(reminderJobOptions(id, due, new Date('2027-01-16T00:00:00Z')).delay).toBe(0);
  });

  it('links to the job on the board', () => {
    expect(jobLink('http://localhost:5173', 'abc')).toBe('http://localhost:5173/board?job=abc');
  });
});
