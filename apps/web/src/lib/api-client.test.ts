import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { ApiError, ContractError, createApiClient, NetworkError } from './api-client.ts';

const ok = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const problem = (status: number) =>
  new Response(
    JSON.stringify({
      type: 'https://trackfill.app/problems/not-found',
      title: 'Not found',
      status,
      detail: 'No such job',
    }),
    { status, headers: { 'content-type': 'application/problem+json' } },
  );

describe('api client', () => {
  it('validates responses against the schema', async () => {
    const client = createApiClient(() => Promise.resolve(ok({ name: 'x' })), 0);
    await expect(client.request('/a', { schema: z.object({ name: z.string() }) })).resolves.toEqual(
      {
        name: 'x',
      },
    );
    await expect(
      client.request('/a', { schema: z.object({ id: z.number() }) }),
    ).rejects.toBeInstanceOf(ContractError);
  });

  it('turns problem+json into an ApiError', async () => {
    const client = createApiClient(() => Promise.resolve(problem(404)), 0);
    const error: unknown = await client.request('/a').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(404);
    expect((error as ApiError).message).toBe('No such job');
    expect((error as ApiError).isUnauthenticated).toBe(false);
  });

  it('makes a generic problem from a body that is not JSON', async () => {
    const client = createApiClient(
      () =>
        Promise.resolve(
          new Response('<html>Bad gateway</html>', { status: 401, statusText: 'Unauthorized' }),
        ),
      0,
    );
    const error = (await client.request('/a').catch((caught: unknown) => caught)) as ApiError;
    expect(error.isUnauthenticated).toBe(true);
    expect(error.problem.title).toBe('Unauthorized');
  });

  it('retries reads on network errors and gateway failures, then succeeds', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(ok({ fine: true }));
    const client = createApiClient(fetchImpl, 0);
    await expect(
      client.request('/a', { schema: z.object({ fine: z.boolean() }) }),
    ).resolves.toEqual({
      fine: true,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('gives up after three read attempts', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline'));
    const client = createApiClient(fetchImpl, 0);
    await expect(client.request('/a')).rejects.toBeInstanceOf(NetworkError);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('never retries writes', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 503 }));
    const client = createApiClient(fetchImpl, 0);
    await expect(client.request('/a', { method: 'POST', body: {} })).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('does not retry client errors', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(problem(404));
    const client = createApiClient(fetchImpl, 0);
    await expect(client.request('/a')).rejects.toBeInstanceOf(ApiError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('sends JSON with same-origin credentials and lets aborts through', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    const client = createApiClient(fetchImpl, 0);
    await client.request('/a', {
      method: 'PATCH',
      body: { a: 1 },
      headers: { 'idempotency-key': 'k' },
    });
    const init = fetchImpl.mock.calls[0]?.[1];
    expect(init).toMatchObject({
      method: 'PATCH',
      credentials: 'same-origin',
      body: '{"a":1}',
      headers: { 'content-type': 'application/json', 'idempotency-key': 'k' },
    });

    const aborting = createApiClient(
      () => Promise.reject(new DOMException('stop', 'AbortError')),
      0,
    );
    await expect(aborting.request('/a')).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('sends a raw body with its own content type', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    const file = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    await createApiClient(fetchImpl, 0).request('/upload', {
      method: 'PUT',
      rawBody: { data: file, contentType: 'application/pdf' },
    });
    const init = fetchImpl.mock.calls[0]?.[1];
    expect(init?.body).toBe(file);
    expect(init?.headers).toMatchObject({ 'content-type': 'application/pdf' });
  });
});
