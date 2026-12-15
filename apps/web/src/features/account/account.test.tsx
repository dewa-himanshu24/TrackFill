import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { createFakeServer } from '../../testing/fake-server.ts';
import { renderApp } from '../../testing/render-app.tsx';
import { browserTimeZone } from './time-zones.ts';

afterEach(cleanup);

describe('time zone', () => {
  it("saves the browser's zone once for a user who never set one", async () => {
    const server = createFakeServer({ me: { timezone: 'UTC', timezoneSet: false } });
    renderApp(server, '/board');
    await waitFor(() => {
      expect(server.me.timezoneSet).toBe(true);
    });
    expect(server.me.timezone).toBe(browserTimeZone());
    expect(server.requests.filter((request) => request === 'PATCH /api/v1/me')).toHaveLength(1);
  });

  it('leaves a chosen zone alone', async () => {
    const server = createFakeServer({ me: { timezone: 'America/New_York', timezoneSet: true } });
    renderApp(server, '/board');
    await screen.findByRole('heading', { name: 'Board' });
    expect(server.requests).not.toContain('PATCH /api/v1/me');
  });
});

describe('reminder settings', () => {
  it('changes the time zone and turns reminder emails off', async () => {
    const server = createFakeServer();
    renderApp(server, '/profile');
    await userEvent.selectOptions(await screen.findByLabelText('Time zone'), 'America/New_York');
    await screen.findByText('Reminder settings saved.');
    expect(server.me.timezone).toBe('America/New_York');

    await userEvent.click(screen.getByRole('checkbox', { name: 'Email me reminders' }));
    await waitFor(() => {
      expect(server.me.reminderEmails).toBe(false);
    });
    expect(
      screen.getByRole<HTMLInputElement>('checkbox', { name: 'Email me reminders' }).checked,
    ).toBe(false);
  });
});
