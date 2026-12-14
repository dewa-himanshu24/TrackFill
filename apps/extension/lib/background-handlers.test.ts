import { describe, expect, it, vi } from 'vitest';

import { fakeJob, memoryStore, SECRET } from '../testing/fakes.ts';
import type { ExtensionApi } from './api.ts';
import { createBackgroundHandlers } from './background-handlers.ts';
import { ApiError, NoConsentError, NotConnectedError, OfflineError } from './errors.ts';
import type { QueuedSave } from './storage.ts';
import type { TokenManager } from './tokens.ts';

const WEB = 'http://localhost:5173';
const fields = { title: 'SRE', company: 'Acme', url: 'https://jobs.acme.example/sre' };

type Mocked<T> = { [K in keyof T]: ReturnType<typeof vi.fn> };

function setup(
  api: Partial<Mocked<ExtensionApi>> = {},
  tokens: Partial<Mocked<TokenManager>> = {},
) {
  const queue = memoryStore<QueuedSave[]>([]);
  const apiMocks = {
    lookup: vi.fn().mockResolvedValue({ match: null }),
    createJob: vi.fn().mockResolvedValue({ job: fakeJob(), duplicate: false }),
    markApplied: vi.fn().mockResolvedValue(fakeJob({ stage: 'applied' })),
    ...api,
  };
  const tokenMocks = {
    connect: vi.fn().mockResolvedValue(undefined),
    accessToken: vi.fn().mockResolvedValue(SECRET('a')),
    disconnect: vi.fn().mockResolvedValue(undefined),
    ...tokens,
  };
  return {
    queue,
    api: apiMocks,
    tokens: tokenMocks,
    handlers: createBackgroundHandlers({
      api: apiMocks as unknown as ExtensionApi,
      tokens: tokenMocks as unknown as TokenManager,
      queue,
      webOrigin: WEB,
    }),
  };
}

const save = (force = false) =>
  ({ type: 'save-from-page', fields, source: 'naukri', force }) as const;

describe('background: connect from the web app', () => {
  it('accepts codes only from the web origin', async () => {
    const { handlers, tokens } = setup();
    const message = { type: 'trackfill/connect', code: SECRET('c') };
    expect(await handlers.handleExternal(message, 'https://evil.example')).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(await handlers.handleExternal({ type: 'other' }, WEB)).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(tokens.connect).not.toHaveBeenCalled();
    expect(await handlers.handleExternal(message, WEB)).toEqual({ ok: true });
    expect(tokens.connect).toHaveBeenCalledWith(SECRET('c'));
  });

  it('reports missing consent and failed exchanges', async () => {
    const message = { type: 'trackfill/connect', code: SECRET('c') };
    const noConsent = setup({}, { connect: vi.fn().mockRejectedValue(new NoConsentError('x')) });
    expect(await noConsent.handlers.handleExternal(message, WEB)).toEqual({
      ok: false,
      reason: 'no-consent',
    });
    const refused = setup({}, { connect: vi.fn().mockRejectedValue(new NotConnectedError('x')) });
    expect(await refused.handlers.handleExternal(message, WEB)).toEqual({
      ok: false,
      reason: 'exchange-failed',
    });
  });
});

describe('background: saving from a board page', () => {
  it('saves a new job', async () => {
    const { handlers, api } = setup();
    expect(await handlers.handle(save())).toMatchObject({ kind: 'saved' });
    expect(api.createJob).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'SRE', company: 'Acme', source: 'naukri', stage: 'saved' }),
      expect.any(String),
    );
  });

  it('shows the existing job for the same URL instead of saving', async () => {
    const existing = fakeJob({ stage: 'applied' });
    const { handlers, api } = setup({
      lookup: vi.fn().mockResolvedValue({ match: { kind: 'url', job: existing } }),
    });
    expect(await handlers.handle(save(true))).toEqual({ kind: 'exact', job: existing });
    expect(api.createJob).not.toHaveBeenCalled();
  });

  it('warns about a similar job unless forced', async () => {
    const similar = fakeJob();
    const lookup = vi.fn().mockResolvedValue({ match: { kind: 'similar', job: similar } });
    const { handlers, api } = setup({ lookup });
    expect(await handlers.handle(save())).toEqual({ kind: 'similar', job: similar });
    expect(api.createJob).not.toHaveBeenCalled();
    expect(await handlers.handle(save(true))).toMatchObject({ kind: 'saved' });
  });

  it('queues when offline and reports other failures', async () => {
    const offline = setup({
      lookup: vi.fn().mockRejectedValue(new OfflineError('x')),
      createJob: vi.fn().mockRejectedValue(new OfflineError('x')),
    });
    expect(await offline.handlers.handle(save())).toEqual({ kind: 'queued' });
    expect(offline.queue.value).toHaveLength(1);

    const signedOut = setup({ lookup: vi.fn().mockRejectedValue(new NotConnectedError('x')) });
    expect(await signedOut.handlers.handle(save())).toEqual({
      kind: 'error',
      reason: 'not-connected',
    });

    const rejected = setup({ createJob: vi.fn().mockRejectedValue(new ApiError(400, undefined)) });
    expect(await rejected.handlers.handle(save())).toEqual({ kind: 'error', reason: 'invalid' });

    const incomplete = setup();
    expect(
      await incomplete.handlers.handle({
        type: 'save-from-page',
        fields: { title: 'x' },
        source: 'other',
        force: false,
      }),
    ).toEqual({ kind: 'error', reason: 'invalid' });
  });

  it('reports a duplicate the server found while saving', async () => {
    const job = fakeJob();
    const { handlers } = setup({ createJob: vi.fn().mockResolvedValue({ job, duplicate: true }) });
    expect(await handlers.handle(save())).toEqual({ kind: 'exact', job });
  });
});

describe('background: other requests', () => {
  it('hands out access tokens and reports why it cannot', async () => {
    const { handlers, tokens } = setup();
    expect(await handlers.handle({ type: 'access-token', force: true })).toEqual({
      kind: 'token',
      token: SECRET('a'),
    });
    expect(tokens.accessToken).toHaveBeenCalledWith(true);
    const signedOut = setup(
      {},
      { accessToken: vi.fn().mockRejectedValue(new NotConnectedError('x')) },
    );
    expect(await signedOut.handlers.handle({ type: 'access-token', force: false })).toEqual({
      kind: 'error',
      reason: 'not-connected',
    });
  });

  it('marks jobs applied, flushes the queue and disconnects', async () => {
    const { handlers, tokens } = setup();
    expect(await handlers.handle({ type: 'mark-applied', jobId: 'j' })).toMatchObject({
      kind: 'applied',
    });
    expect(await handlers.handle({ type: 'flush-queue' })).toEqual({
      kind: 'flushed',
      remaining: 0,
    });
    expect(await handlers.handle({ type: 'disconnect' })).toEqual({ kind: 'disconnected' });
    expect(tokens.disconnect).toHaveBeenCalled();

    const failing = setup({ markApplied: vi.fn().mockRejectedValue(new OfflineError('x')) });
    expect(await failing.handlers.handle({ type: 'mark-applied', jobId: 'j' })).toEqual({
      kind: 'error',
      reason: 'offline',
    });
  });
});
