import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { createFakeServer, fakeJob } from '../../testing/fake-server.ts';
import { renderApp } from '../../testing/render-app.tsx';

afterEach(cleanup);

describe('job reminder', () => {
  it('sets a reminder with a note, shows it on the card, then removes it', async () => {
    const job = fakeJob({ title: 'Backend Engineer' });
    const server = createFakeServer({ jobs: [job] });
    renderApp(server, `/board?job=${job.id}`);
    const drawer = await screen.findByRole('dialog', { name: 'Backend Engineer' });

    // jsdom's date input ignores typed characters; a picker sets the whole value at once.
    fireEvent.change(within(drawer).getByLabelText('Remind me on'), {
      target: { value: '2099-01-15' },
    });
    await userEvent.type(within(drawer).getByLabelText('Note (optional)'), 'Email the recruiter');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Set reminder' }));

    expect(await within(drawer).findByText(/Set for 9:00 on .* \(Asia\/Kolkata\)/u)).toBeDefined();
    expect(within(drawer).getByText('Email the recruiter')).toBeDefined();
    expect(server.jobs[0]?.reminder).toMatchObject({
      dueDate: '2099-01-15',
      note: 'Email the recruiter',
    });
    expect(await screen.findByText(/^Reminder /u)).toBeDefined();

    await userEvent.click(within(drawer).getByRole('button', { name: 'Remove reminder' }));
    await waitFor(() => {
      expect(within(drawer).queryByText(/Set for 9:00/u)).toBeNull();
    });
    expect(server.jobs[0]?.reminder).toBeNull();
    expect(within(drawer).getByRole('button', { name: 'Set reminder' })).toBeDefined();
  });

  it('asks for a date before saving', async () => {
    const job = fakeJob({ title: 'Data Engineer' });
    const server = createFakeServer({ jobs: [job] });
    renderApp(server, `/board?job=${job.id}`);
    const drawer = await screen.findByRole('dialog', { name: 'Data Engineer' });
    await userEvent.click(within(drawer).getByRole('button', { name: 'Set reminder' }));
    expect(within(drawer).getByRole('alert').textContent).toBe('Choose a date');
    expect(server.requests.some((request) => request.startsWith('PUT'))).toBe(false);
  });

  it('keeps the reminder and says so when removing fails', async () => {
    const job = fakeJob({ title: 'Platform Engineer' });
    job.reminder = {
      id: '0190a000-0000-7000-a000-000000000001',
      jobId: job.id,
      dueDate: '2099-02-01',
      timeZone: 'Asia/Kolkata',
      dueAt: '2099-02-01T03:30:00.000Z',
      note: null,
      status: 'pending',
      sentAt: null,
    };
    const server = createFakeServer({ jobs: [job] });
    server.failures.set(`DELETE /api/v1/jobs/${job.id}/reminder`, 500);
    renderApp(server, `/board?job=${job.id}`);
    const drawer = await screen.findByRole('dialog', { name: 'Platform Engineer' });
    await userEvent.click(within(drawer).getByRole('button', { name: 'Remove reminder' }));
    expect(
      await within(drawer).findByText("Couldn't remove the reminder. Try again."),
    ).toBeDefined();
    expect(await within(drawer).findByText(/Set for 9:00/u)).toBeDefined();
  });
});
