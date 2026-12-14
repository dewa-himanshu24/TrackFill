import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

import { OfflineError } from '../lib/errors.ts';
import type { PageRead } from '../lib/page-reader.ts';
import { CONSENT_VERSION, consentItem, queueItem, tokensItem } from '../lib/storage.ts';
import { fakeJob, tokens } from '../testing/fakes.ts';
import { App } from './App.tsx';
import type { Services } from './services.ts';

const WEB = 'http://localhost:5173';

const parsedPage: PageRead = {
  kind: 'parsed',
  parse: {
    ok: true,
    source: 'career-page',
    fields: {
      title: 'Data Engineer',
      company: 'Globex',
      location: 'Pune',
      url: 'https://globex.example/jobs/7',
    },
    missing: ['salaryText', 'expText', 'description'],
  },
};

type Mock = ReturnType<typeof vi.fn>;

/** Fake services; the mocks come back separately so tests can inspect them. */
function services(
  overrides: { readPage?: Mock; noSidePanel?: boolean } = {},
  api: { lookup?: Mock; createJob?: Mock } = {},
) {
  const mocks = {
    lookup: api.lookup ?? vi.fn().mockResolvedValue({ match: null }),
    createJob:
      api.createJob ??
      vi.fn().mockResolvedValue({ job: fakeJob({ title: 'Data Engineer' }), duplicate: false }),
    markApplied: vi.fn().mockResolvedValue(fakeJob({ stage: 'applied' })),
    readPage: overrides.readPage ?? vi.fn().mockResolvedValue(parsedPage),
    allowSite: vi.fn().mockResolvedValue(true),
    background: vi.fn().mockResolvedValue({}),
    openTab: vi.fn().mockResolvedValue(undefined),
    openSidePanel: vi.fn().mockResolvedValue(undefined),
  };
  const value = {
    api: { lookup: mocks.lookup, createJob: mocks.createJob, markApplied: mocks.markApplied },
    readPage: mocks.readPage,
    allowSite: mocks.allowSite,
    background: mocks.background,
    openTab: mocks.openTab,
    openSidePanel: overrides.noSidePanel === true ? undefined : mocks.openSidePanel,
    webOrigin: WEB,
  } as unknown as Services;
  return { services: value, mocks };
}

async function connected() {
  await consentItem.setValue({ version: CONSENT_VERSION, acceptedAt: new Date().toISOString() });
  await tokensItem.setValue(tokens());
}

beforeEach(() => {
  fakeBrowser.reset();
});
afterEach(cleanup);

describe('first run', () => {
  it('asks for consent before anything else, then for the account', async () => {
    const fake = services();
    render(<App services={fake.services} surface="popup" />);
    expect(await screen.findByRole('heading', { name: 'Before you start' })).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.getByRole('status').textContent).toContain('Nothing is sent');
    expect(fake.mocks.readPage).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'I agree' }));
    expect(await screen.findByRole('heading', { name: 'Connect your account' })).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: 'Connect TrackFill' }));
    expect(fake.mocks.openTab).toHaveBeenCalledWith(`${WEB}/connect-extension`);
    expect(fake.mocks.readPage).not.toHaveBeenCalled();

    await tokensItem.setValue(tokens());
    expect(await screen.findByRole('heading', { name: 'Save this job' })).toBeDefined();
  });
});

describe('saving from the popup', () => {
  beforeEach(connected);

  it('reads the page, lets the user edit, saves, and marks applied', async () => {
    const fake = services();
    render(<App services={fake.services} surface="popup" />);
    const title = await screen.findByLabelText<HTMLInputElement>(/Job title/u);
    expect(title.value).toBe('Data Engineer');
    expect(fake.mocks.lookup).toHaveBeenCalledWith({
      url: 'https://globex.example/jobs/7',
      company: 'Globex',
      title: 'Data Engineer',
    });
    await userEvent.type(screen.getByLabelText('Salary'), '₹30 LPA');
    await userEvent.click(screen.getByRole('button', { name: 'Save job' }));
    expect(await screen.findByText('Saved to your board.')).toBeDefined();
    expect(fake.mocks.createJob).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Data Engineer', salaryText: '₹30 LPA', location: 'Pune' }),
      expect.any(String),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Mark as applied' }));
    expect(await screen.findByText('Marked as applied.')).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: 'Open in TrackFill' }));
    expect(fake.mocks.openTab).toHaveBeenLastCalledWith(
      expect.stringContaining(`${WEB}/jobs?job=`),
    );
  });

  it('shows the saved job instead of a form for a duplicate URL', async () => {
    const existing = fakeJob({
      stage: 'applied',
      appliedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
    });
    render(
      <App
        services={
          services(
            {},
            { lookup: vi.fn().mockResolvedValue({ match: { kind: 'url', job: existing } }) },
          ).services
        }
        surface="popup"
      />,
    );
    expect(await screen.findByText('Already saved – Applied 3 days ago')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Save job' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mark as applied' })).toBeNull();
  });

  it('warns about a similar job and offers Save anyway', async () => {
    const similar = fakeJob({ title: 'Sr. Data Engineer', company: 'Globex' });
    render(
      <App
        services={
          services(
            {},
            { lookup: vi.fn().mockResolvedValue({ match: { kind: 'similar', job: similar } }) },
          ).services
        }
        surface="popup"
      />,
    );
    expect(
      (await screen.findByText(/Looks like you saved Sr\. Data Engineer at Globex/u)).textContent,
    ).toContain('Saved today');
    expect(screen.getByRole('button', { name: 'Save anyway' })).toBeDefined();
  });

  it('queues the save when offline and shows it in the footer', async () => {
    const fake = services(
      {},
      {
        lookup: vi.fn().mockRejectedValue(new OfflineError('x')),
        createJob: vi.fn().mockRejectedValue(new OfflineError('x')),
      },
    );
    render(<App services={fake.services} surface="popup" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Save job' }));
    expect(await screen.findByText(/You’re offline/u)).toBeDefined();
    expect(await screen.findByText('1 save waiting to sync')).toBeDefined();
    expect((await queueItem.getValue())[0]?.input.title).toBe('Data Engineer');
    await userEvent.click(screen.getByRole('button', { name: 'Sync now' }));
    expect(fake.mocks.background).toHaveBeenCalledWith({ type: 'flush-queue' });
  });

  it('pre-fills an unreadable page from the tab and requires title and company', async () => {
    const fake = services({
      readPage: vi
        .fn()
        .mockResolvedValue({ kind: 'unreadable', title: 'New Tab', url: 'chrome://newtab/' }),
    });
    render(<App services={fake.services} surface="popup" />);
    expect(await screen.findByText(/This page can’t be read/u)).toBeDefined();
    expect(screen.getByLabelText<HTMLInputElement>(/Job title/u).value).toBe('New Tab');
    expect(screen.getByLabelText<HTMLInputElement>(/Company/u).required).toBe(true);
  });

  it('shows why a save failed', async () => {
    const { ApiError, NotConnectedError } = await import('../lib/errors.ts');
    const failing = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(400, undefined))
      .mockRejectedValueOnce(new NotConnectedError('x'))
      .mockRejectedValueOnce(new Error('boom'));
    render(<App services={services({}, { createJob: failing }).services} surface="popup" />);
    const saveButton = await screen.findByRole('button', { name: 'Save job' });
    for (const message of [
      'Fill in the job title and company.',
      'The extension was signed out. Connect it again.',
      'Something went wrong. Try again.',
    ]) {
      await userEvent.click(saveButton);
      expect((await screen.findByRole('alert')).textContent).toBe(message);
    }
  });

  it('disconnects and opens the side panel from the footer', async () => {
    const fake = services();
    render(<App services={fake.services} surface="popup" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    expect(fake.mocks.background).toHaveBeenCalledWith({ type: 'disconnect' });
    await userEvent.click(screen.getByRole('button', { name: 'Open side panel' }));
    expect(fake.mocks.openSidePanel).toHaveBeenCalled();
  });
});

describe('side panel', () => {
  beforeEach(connected);

  it('reads only when asked, and asks for site access when needed', async () => {
    const readPage = vi
      .fn()
      .mockResolvedValueOnce({
        kind: 'no-access',
        origin: 'https://globex.example',
        title: 't',
        url: 'https://globex.example/x',
      })
      .mockResolvedValueOnce(parsedPage);
    const fake = services({ readPage, noSidePanel: true });
    render(<App services={fake.services} surface="sidepanel" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Read this page' }));
    expect(readPage).toHaveBeenCalledTimes(1);
    await userEvent.click(await screen.findByRole('button', { name: 'Allow on this site' }));
    expect(fake.mocks.allowSite).toHaveBeenCalledWith('https://globex.example');
    await waitFor(() => {
      expect(readPage).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByLabelText(/Job title/u)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Open side panel' })).toBeNull();
  });
});
