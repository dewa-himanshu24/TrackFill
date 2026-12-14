import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createFakeServer, FAKE_CONNECT_CODE, fakeJob } from './testing/fake-server.ts';
import { renderApp } from './testing/render-app.tsx';

afterEach(cleanup);

describe('signing in', () => {
  it('sends a signed-out visitor to sign-in and back to the board after demo sign-in', async () => {
    const server = createFakeServer({
      signedIn: false,
      jobs: [fakeJob({ title: 'Platform Engineer' })],
    });
    const { router } = renderApp(server, '/board');

    expect(await screen.findByRole('heading', { name: 'Sign in to TrackFill' })).toBeDefined();
    expect(router.state.location.search).toEqual({ redirect: '/board' });
    expect(await screen.findByRole('button', { name: 'Continue with Google' })).toHaveProperty(
      'disabled',
      true,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Sign in as the demo user' }));

    expect(await screen.findByRole('heading', { name: 'Board' })).toBeDefined();
    expect(await screen.findByRole('link', { name: 'Platform Engineer' })).toBeDefined();
  });

  it('ignores a redirect that points off the site', async () => {
    const server = createFakeServer({ signedIn: false });
    const { router } = renderApp(server, '/sign-in?redirect=%2F%2Fevil.example');
    await screen.findByRole('heading', { name: 'Sign in to TrackFill' });
    expect(router.state.location.search).toEqual({});
  });
});

describe('board', () => {
  it('shows every stage as a column with its cards in order', async () => {
    const server = createFakeServer({
      jobs: [
        fakeJob({ title: 'Second', position: 'b' }),
        fakeJob({ title: 'First', position: 'a' }),
        fakeJob({ title: 'Interviewing', stage: 'interview', position: 'a' }),
      ],
    });
    renderApp(server, '/board');

    const saved = await screen.findByRole('region', { name: /Saved/u });
    const titles = within(saved)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(titles).toEqual(['First', 'Second']);
    expect(
      within(screen.getByRole('region', { name: /Interview/u })).getByText('Interviewing'),
    ).toBeDefined();
    expect(screen.getAllByRole('region')).toHaveLength(7);
    expect(screen.getByRole('button', { name: 'Move First' })).toBeDefined();
  });

  it('shows an empty state with no jobs', async () => {
    renderApp(createFakeServer(), '/board');
    expect(await screen.findByText('No jobs yet. Add one to start your board.')).toBeDefined();
  });

  it('shows an error with a retry that recovers', async () => {
    const server = createFakeServer({ jobs: [fakeJob({ title: 'Back again' })] });
    server.failures.set('GET /api/v1/jobs', 500);
    renderApp(server, '/board');

    expect(await screen.findByRole('alert')).toBeDefined();
    server.failures.clear();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Back again' })).toBeDefined();
  });
});

describe('job drawer', () => {
  it('moves a job with the stage menu and shows its timeline', async () => {
    const job = fakeJob({ title: 'Backend Engineer' });
    const server = createFakeServer({ jobs: [job] });
    renderApp(server, `/board?job=${job.id}`);

    const drawer = await screen.findByRole('dialog', { name: 'Backend Engineer' });
    expect(await within(drawer).findByText('Saved in Saved')).toBeDefined();

    await userEvent.selectOptions(within(drawer).getByLabelText('Stage'), 'applied');

    await waitFor(() => {
      expect(server.jobs[0]?.stage).toBe('applied');
    });
    const applied = screen.getByRole('region', { name: /Applied/u });
    expect(within(applied).getByText('Backend Engineer')).toBeDefined();
  });

  it('puts the job back and says so when a move fails', async () => {
    const job = fakeJob({ title: 'Data Engineer' });
    const server = createFakeServer({ jobs: [job] });
    server.failures.set('POST /api/v1/jobs/', 500);
    renderApp(server, `/board?job=${job.id}`);

    const drawer = await screen.findByRole('dialog', { name: 'Data Engineer' });
    await userEvent.selectOptions(within(drawer).getByLabelText('Stage'), 'offer');

    expect(
      await screen.findByText(`Couldn't move "Data Engineer". It's back where it was.`),
    ).toBeDefined();
    const saved = screen.getByRole('region', { name: /Saved/u });
    expect(within(saved).getByText('Data Engineer')).toBeDefined();
    expect(within(drawer).getByLabelText<HTMLSelectElement>('Stage').value).toBe('saved');
  });

  it('saves edited details and keeps them after a refetch', async () => {
    const job = fakeJob({ title: 'Old title' });
    const server = createFakeServer({ jobs: [job] });
    renderApp(server, `/board?job=${job.id}`);

    const drawer = await screen.findByRole('dialog', { name: 'Old title' });
    const title = within(drawer).getByLabelText(/Job title/u);
    await userEvent.clear(title);
    await userEvent.type(title, 'New title');
    await userEvent.type(within(drawer).getByLabelText('Notes'), 'Referral from Asha');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Save changes' }));

    expect(await within(drawer).findByText('Saved', { selector: '[role="status"]' })).toBeDefined();
    expect(server.jobs[0]).toMatchObject({ title: 'New title', notes: 'Referral from Asha' });
  });

  it('refuses to save without a title', async () => {
    const job = fakeJob({ title: 'Keep me' });
    const server = createFakeServer({ jobs: [job] });
    renderApp(server, `/board?job=${job.id}`);

    const drawer = await screen.findByRole('dialog', { name: 'Keep me' });
    await userEvent.clear(within(drawer).getByLabelText(/Job title/u));
    await userEvent.click(within(drawer).getByRole('button', { name: 'Save changes' }));

    expect(within(drawer).getByText('Required')).toBeDefined();
    expect(server.requests.filter((request) => request.startsWith('PATCH'))).toEqual([]);
  });

  it('deletes a job after confirmation', async () => {
    const job = fakeJob({ title: 'Remove me' });
    const server = createFakeServer({ jobs: [job] });
    renderApp(server, `/board?job=${job.id}`);

    const drawer = await screen.findByRole('dialog', { name: 'Remove me' });
    await userEvent.click(within(drawer).getByRole('button', { name: 'Delete job' }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('No jobs yet. Add one to start your board.')).toBeDefined();
    expect(server.jobs).toEqual([]);
  });
});

describe('adding a job', () => {
  it('adds a job and opens it', async () => {
    const server = createFakeServer();
    renderApp(server, '/board');

    await userEvent.click(await screen.findByRole('button', { name: 'Add job' }));
    const dialog = screen.getByRole('dialog', { name: 'Add a job' });
    await userEvent.type(within(dialog).getByLabelText(/Job title/u), 'Frontend Engineer');
    await userEvent.type(within(dialog).getByLabelText(/Company/u), 'Acme');
    await userEvent.type(within(dialog).getByLabelText('Posting URL'), 'not a link');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add job' }));
    expect(within(dialog).getByText('Enter a full link starting with https://')).toBeDefined();

    await userEvent.clear(within(dialog).getByLabelText('Posting URL'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add job' }));

    expect(await screen.findByRole('dialog', { name: 'Frontend Engineer' })).toBeDefined();
    expect(server.jobs.map((job) => job.title)).toEqual(['Frontend Engineer']);
  });
});

describe('list view', () => {
  it('lists jobs and keeps filters in the URL', async () => {
    const server = createFakeServer({ jobs: [fakeJob({ title: 'Listed', company: 'Globex' })] });
    const { router } = renderApp(server, '/jobs');

    expect(await screen.findByRole('cell', { name: 'Globex' })).toBeDefined();
    await userEvent.selectOptions(screen.getByLabelText('Stage'), 'offer');
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ stage: 'offer' });
    });
    expect(server.requests.some((request) => request === 'GET /api/v1/jobs')).toBe(true);
  });

  it('drops filter values that are not valid', async () => {
    const { router } = renderApp(createFakeServer(), '/jobs?stage=bogus&sort=company-asc');
    await screen.findByRole('heading', { name: 'All jobs' });
    expect(router.state.location.search).toEqual({ sort: 'company-asc' });
  });
});

describe('connecting the extension', () => {
  afterEach(() => {
    delete (globalThis as { chrome?: unknown }).chrome;
  });

  it('says so when the extension is not installed', async () => {
    const server = createFakeServer();
    renderApp(server, '/connect-extension');
    await userEvent.click(await screen.findByRole('button', { name: 'Connect extension' }));
    expect((await screen.findByRole('alert')).textContent).toContain("isn't installed");
  });

  it('hands a one-time code to the extension and confirms', async () => {
    const sendMessage = vi.fn().mockResolvedValue({ ok: true });
    (globalThis as { chrome?: unknown }).chrome = { runtime: { sendMessage } };
    const server = createFakeServer();
    renderApp(server, '/connect-extension');
    await userEvent.click(await screen.findByRole('button', { name: 'Connect extension' }));
    expect((await screen.findByRole('status')).textContent).toContain('Connected');
    expect(sendMessage).toHaveBeenCalledWith('cbcbhidkkgngehlbjinaicfpimefjjnj', {
      type: 'trackfill/connect',
      code: FAKE_CONNECT_CODE,
    });
    expect(screen.queryByRole('button', { name: 'Connect extension' })).toBeNull();
  });

  it('asks for consent in the extension first when it has none', async () => {
    (globalThis as { chrome?: unknown }).chrome = {
      runtime: { sendMessage: vi.fn().mockResolvedValue({ ok: false, reason: 'no-consent' }) },
    };
    renderApp(createFakeServer(), '/connect-extension');
    await userEvent.click(await screen.findByRole('button', { name: 'Connect extension' }));
    expect((await screen.findByRole('alert')).textContent).toContain('accept the data notice');
  });

  it('reports a failure to get a code', async () => {
    const server = createFakeServer();
    server.failures.set('POST /api/v1/extension/codes', 500);
    renderApp(server, '/connect-extension');
    await userEvent.click(await screen.findByRole('button', { name: 'Connect extension' }));
    expect((await screen.findByRole('alert')).textContent).toContain("Couldn't connect");
  });
});
