import { describe, expect, it } from 'vitest';

import { reminderDueAt } from './reminder-time.ts';

describe('reminderDueAt', () => {
  it.each([
    ['2027-01-15', 'Asia/Kolkata', '2027-01-15T03:30:00.000Z'],
    ['2027-01-15', 'America/New_York', '2027-01-15T14:00:00.000Z'],
    // Daylight saving starts in New York on 14 March 2027 and ends on 7 November 2027.
    ['2027-03-14', 'America/New_York', '2027-03-14T13:00:00.000Z'],
    ['2027-11-07', 'America/New_York', '2027-11-07T14:00:00.000Z'],
    ['2027-06-01', 'America/Los_Angeles', '2027-06-01T16:00:00.000Z'],
    ['2027-06-01', 'UTC', '2027-06-01T09:00:00.000Z'],
    ['2027-06-01', 'Asia/Calcutta', '2027-06-01T03:30:00.000Z'],
  ])('fires at 9:00 on %s in %s', (date, zone, expected) => {
    expect(reminderDueAt(date, zone).toISOString()).toBe(expected);
  });
});
