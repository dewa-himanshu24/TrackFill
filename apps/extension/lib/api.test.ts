import { describe, expect, it, vi } from 'vitest';

import { fakeJob, json, scriptedFetch, SECRET, sentBody } from '../testing/fakes.ts';
import { createExtensionApi } from './api.ts';
import { ApiError, NoConsentError, NotConnectedError, OfflineError } from './errors.ts';

const ORIGIN = 'http://localhost:5173';

function api(fetchFn: typeof fetch, consent = true) {
  const accessToken = vi.fn((force: boolean) => Promise.resolve(force ? SECRET('b') : SECRET('a')));
  return {
    accessToken,
    api: createExtensionApi({
      fetch: fetchFn,
      origin: ORIGIN,
      accessToken,
      hasConsent: () => Promise.resolve(consent),
    }),
  };
}

describe('extension API', () => {
  it('sends the bearer token, never cookies, and parses the response', async () => {
    const { fetch, calls } = scriptedFetch(json(200, { match: null }));
    const result = await api(fetch).api.lookup({
      url: 'https://x.example/1',
      company: '',
      title: undefined,
    });
    expect(result).toEqual({ match: null });
    expect(calls[0]?.url).toBe(`${ORIGIN}/api/v1/jobs/lookup?url=https%3A%2F%2Fx.example%2F1`);
    expect(calls[0]?.init?.credentials).toBe('omit');
    expect(calls[0]?.init?.headers).toMatchObject({ authorization: `Bearer ${SECRET('a')}` });
  });

  it('sends nothing without consent', async () => {
    const { fetch, calls } = scriptedFetch();
    await expect(api(fetch, false).api.markApplied('id')).rejects.toThrow(NoConsentError);
    expect(calls).toHaveLength(0);
  });

  it('refreshes once after a 401, then gives up', async () => {
    const job = fakeJob({ stage: 'applied' });
    const retried = scriptedFetch(json(401, {}), json(200, job));
    const first = api(retried.fetch);
    expect(await first.api.markApplied(job.id)).toEqual(job);
    expect(first.accessToken).toHaveBeenLastCalledWith(true);
    expect(sentBody(retried.calls[1])).toEqual({
      stage: 'applied',
      afterId: null,
    });

    const refused = scriptedFetch(json(401, {}), json(401, {}));
    await expect(api(refused.fetch).api.markApplied(job.id)).rejects.toThrow(NotConnectedError);
  });

  it('sends an idempotency key with saves and classifies failures', async () => {
    const job = fakeJob();
    const { fetch, calls } = scriptedFetch(
      json(201, { job, duplicate: false }),
      new TypeError('Failed to fetch'),
      json(503, {}),
      json(400, {
        type: 'https://trackfill.app/problems/validation',
        title: 'Invalid request',
        status: 400,
        detail: 'title: Required',
      }),
      json(404, 'not json problem'),
    );
    const { api: client } = api(fetch);
    const input = { title: 'x', company: 'y', source: 'other', stage: 'saved' } as const;
    expect((await client.createJob(input, 'key-123')).job).toEqual(job);
    expect(calls[0]?.init?.headers).toMatchObject({ 'idempotency-key': 'key-123' });
    await expect(client.createJob(input, 'k')).rejects.toThrow(OfflineError);
    await expect(client.createJob(input, 'k')).rejects.toThrow(OfflineError);
    const invalid = await client.createJob(input, 'k').catch((error: unknown) => error);
    expect(invalid).toBeInstanceOf(ApiError);
    expect((invalid as ApiError).message).toBe('title: Required');
    const notFound = await client.markApplied('id').catch((error: unknown) => error);
    expect((notFound as ApiError).status).toBe(404);
  });
});
