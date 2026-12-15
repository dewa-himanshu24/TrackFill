import { describe, expect, it } from 'vitest';

import { createHarness, fakeUsers, userId, userRow } from '../testing/fakes.ts';
import { createAccountService } from './account-service.ts';

const alice = userId(1);

function setup(row = userRow(alice)) {
  const harness = createHarness();
  const users = fakeUsers([row]);
  const changes: string[] = [];
  const account = createAccountService({
    users,
    clock: harness.clock,
    reminders: {
      changeTimeZone: (_userId, zone) => {
        changes.push(zone);
        return Promise.resolve();
      },
    },
  });
  return { account, users, changes, clock: harness.clock };
}

describe('account service', () => {
  it('returns the signed-in user with the reminder settings', async () => {
    const { account } = setup();
    expect(await account.get(alice)).toMatchObject({
      timezone: 'Asia/Kolkata',
      timezoneSet: false,
      reminderEmails: true,
    });
  });

  it("saves the browser's zone once, and moves pending reminders", async () => {
    const { account, changes } = setup();
    const first = await account.update(alice, {
      timezone: 'America/New_York',
      timezoneSource: 'browser',
    });
    expect(first).toMatchObject({ timezone: 'America/New_York', timezoneSet: true });
    expect(changes).toEqual(['America/New_York']);

    const second = await account.update(alice, {
      timezone: 'Europe/Paris',
      timezoneSource: 'browser',
    });
    expect(second.timezone).toBe('America/New_York');
    expect(changes).toEqual(['America/New_York']);
  });

  it('lets the user choose a zone at any time', async () => {
    const { account, changes } = setup(
      userRow(alice, { timezoneSetAt: new Date('2026-12-01T00:00:00Z') }),
    );
    const updated = await account.update(alice, { timezone: 'Europe/Paris' });
    expect(updated.timezone).toBe('Europe/Paris');
    expect(changes).toEqual(['Europe/Paris']);
  });

  it('does not move reminders when the zone is unchanged', async () => {
    const { account, changes } = setup();
    await account.update(alice, { timezone: 'Asia/Kolkata', timezoneSource: 'browser' });
    expect(changes).toEqual([]);
  });

  it('turns reminder emails off and on', async () => {
    const { account } = setup();
    expect((await account.update(alice, { reminderEmails: false })).reminderEmails).toBe(false);
    expect((await account.update(alice, { reminderEmails: true })).reminderEmails).toBe(true);
  });

  it('refuses a user that does not exist', async () => {
    const { account } = setup();
    await expect(account.get(userId(9))).rejects.toThrow('Sign in');
    await expect(account.update(userId(9), { reminderEmails: false })).rejects.toThrow('Sign in');
  });
});
