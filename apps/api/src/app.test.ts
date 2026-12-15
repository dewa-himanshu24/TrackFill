import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from './app.ts';
import type { AppDependencies } from './app.ts';
import { fakeAccount, fakeAppDependencies, userId, userRow } from './testing/fakes.ts';

const ORIGIN = 'http://localhost:5173';
const alice = userId(1);
const signedIn = { cookie: `test-user=${alice}`, origin: ORIGIN };

let app: FastifyInstance | undefined;

async function start(overrides: Partial<AppDependencies> = {}) {
  app = await buildApp(fakeAppDependencies(overrides));
  return app;
}

afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe('health', () => {
  it('reports liveness with a request id', async () => {
    const response = await (await start()).inject({ method: 'GET', url: '/healthz' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/u);
  });

  it('echoes an incoming request id', async () => {
    const response = await (
      await start()
    ).inject({
      method: 'GET',
      url: '/healthz',
      headers: { 'x-request-id': 'req-123' },
    });
    expect(response.headers['x-request-id']).toBe('req-123');
  });

  it('reports not ready, naming only the failing check', async () => {
    const server = await start({
      readiness: {
        database: () => Promise.resolve(),
        redis: () => Promise.reject(new Error('connect ECONNREFUSED 127.0.0.1:6379')),
      },
    });
    const response = await server.inject({ method: 'GET', url: '/readyz' });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: 'fail', checks: { database: 'ok', redis: 'fail' } });
    expect(response.body).not.toContain('ECONNREFUSED');
  });
});

describe('errors', () => {
  it('returns problem+json for unknown routes', async () => {
    const response = await (await start()).inject({ method: 'GET', url: '/nope' });
    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toMatchObject({
      type: 'https://trackfill.app/problems/not-found',
      status: 404,
      requestId: response.headers['x-request-id'],
    });
  });

  it('requires sign-in for API routes', async () => {
    const response = await (await start()).inject({ method: 'GET', url: '/api/v1/jobs' });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({
      type: 'https://trackfill.app/problems/unauthenticated',
    });
  });

  it('reports field-level validation errors', async () => {
    const response = await (
      await start()
    ).inject({
      method: 'POST',
      url: '/api/v1/jobs',
      headers: signedIn,
      payload: { title: '', company: 'Acme' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      type: 'https://trackfill.app/problems/validation',
      errors: [expect.objectContaining({ path: 'body.title' })],
    });
  });

  it('hides internal errors', async () => {
    const server = await start({
      account: {
        ...fakeAccount(),
        get: () => Promise.reject(new Error('secret connection string')),
      },
    });
    const response = await server.inject({ method: 'GET', url: '/api/v1/me', headers: signedIn });
    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain('secret');
    expect(response.json()).toMatchObject({ type: 'https://trackfill.app/problems/internal' });
  });
});

describe('security', () => {
  it('blocks state-changing requests from another origin', async () => {
    const response = await (
      await start()
    ).inject({
      method: 'POST',
      url: '/api/v1/jobs',
      headers: { ...signedIn, origin: 'https://evil.example' },
      payload: { title: 'A', company: 'B' },
    });
    expect(response.statusCode).toBe(403);
  });

  it('refuses text/plain bodies', async () => {
    const response = await (
      await start()
    ).inject({
      method: 'POST',
      url: '/api/v1/jobs',
      headers: { ...signedIn, 'content-type': 'text/plain' },
      payload: '{"title":"A","company":"B"}',
    });
    expect(response.statusCode).toBe(415);
  });

  it('sets security headers', async () => {
    const response = await (await start()).inject({ method: 'GET', url: '/healthz' });
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['content-security-policy']).toBeDefined();
  });

  it('rate limits per client', async () => {
    const server = await start({
      config: { webOrigin: ORIGIN, serveDocs: false, googleSignIn: false, rateLimitMax: 2 },
    });
    const statuses = [];
    for (let i = 0; i < 3; i += 1) {
      statuses.push((await server.inject({ method: 'GET', url: '/api/v1/jobs' })).statusCode);
    }
    expect(statuses).toEqual([401, 401, 429]);
  });

  it('tells the web app which sign-in methods exist', async () => {
    const response = await (await start()).inject({ method: 'GET', url: '/api/v1/auth/providers' });
    expect(response.json()).toEqual({ google: false, testSignIn: false });
  });

  it('does not expose the test sign-in route unless test auth is configured', async () => {
    const response = await (
      await start()
    ).inject({
      method: 'POST',
      url: '/api/v1/test/sign-in',
      headers: { origin: ORIGIN },
      payload: {},
    });
    expect(response.statusCode).toBe(404);
  });
});

describe('routes', () => {
  it('creates, lists, moves and deletes a job', async () => {
    const server = await start();
    const created = await server.inject({
      method: 'POST',
      url: '/api/v1/jobs',
      headers: { ...signedIn, 'idempotency-key': 'create-1234' },
      payload: { title: 'Backend Engineer', company: 'Acme', url: 'https://example.com/1' },
    });
    expect(created.statusCode).toBe(201);
    const { job } = created.json<{ job: { id: string } }>();

    const duplicate = await server.inject({
      method: 'POST',
      url: '/api/v1/jobs',
      headers: signedIn,
      payload: { title: 'Again', company: 'Acme', url: 'https://example.com/1' },
    });
    expect(duplicate.statusCode).toBe(200);
    expect(duplicate.json()).toMatchObject({ duplicate: true, job: { id: job.id } });

    const moved = await server.inject({
      method: 'POST',
      url: `/api/v1/jobs/${job.id}/move`,
      headers: signedIn,
      payload: { stage: 'interview', afterId: null },
    });
    expect(moved.json()).toMatchObject({ stage: 'interview' });

    const list = await server.inject({
      method: 'GET',
      url: '/api/v1/jobs?stage=interview',
      headers: signedIn,
    });
    expect(list.json()).toMatchObject({ items: [{ id: job.id }], nextCursor: null });

    const events = await server.inject({
      method: 'GET',
      url: `/api/v1/jobs/${job.id}/events`,
      headers: signedIn,
    });
    expect(events.json<{ items: unknown[] }>().items).toHaveLength(2);

    const removed = await server.inject({
      method: 'DELETE',
      url: `/api/v1/jobs/${job.id}`,
      headers: signedIn,
    });
    expect(removed.statusCode).toBe(204);
    const gone = await server.inject({
      method: 'GET',
      url: `/api/v1/jobs/${job.id}`,
      headers: signedIn,
    });
    expect(gone.statusCode).toBe(404);
  });

  it('returns the current user', async () => {
    const server = await start({ account: fakeAccount([userRow(alice)]) });
    const response = await server.inject({ method: 'GET', url: '/api/v1/me', headers: signedIn });
    expect(response.json()).toEqual({
      id: alice,
      name: 'Asha Rao',
      email: 'asha@example.com',
      image: null,
      country: 'IN',
      timezone: 'Asia/Kolkata',
      timezoneSet: false,
      reminderEmails: true,
      plan: 'free',
    });
  });

  it('saves the time zone and the reminder email setting', async () => {
    const server = await start({ account: fakeAccount([userRow(alice)]) });
    const response = await server.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      headers: signedIn,
      payload: { timezone: 'America/New_York', reminderEmails: false },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      timezone: 'America/New_York',
      timezoneSet: true,
      reminderEmails: false,
    });
    const invalid = await server.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      headers: signedIn,
      payload: { timezone: 'Mars/Olympus' },
    });
    expect(invalid.statusCode).toBe(400);
  });

  it('publishes an OpenAPI document with the job routes', async () => {
    const server = await start();
    const response = await server.inject({ method: 'GET', url: '/docs/json' });
    const document = response.json<{ paths: Record<string, unknown> }>();
    expect(Object.keys(document.paths)).toEqual(
      expect.arrayContaining([
        '/api/v1/jobs',
        '/api/v1/jobs/{id}',
        '/api/v1/jobs/{id}/move',
        '/api/v1/me',
      ]),
    );
    expect(Object.keys(document.paths)).not.toContain('/healthz');
  });
});

describe('extension', () => {
  async function connectExtension(server: FastifyInstance) {
    const code = await server.inject({
      method: 'POST',
      url: '/api/v1/extension/codes',
      headers: signedIn,
    });
    expect(code.statusCode).toBe(201);
    const token = await server.inject({
      method: 'POST',
      url: '/api/v1/extension/token',
      headers: { origin: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop' },
      payload: { grantType: 'code', code: code.json<{ code: string }>().code },
    });
    expect(token.statusCode).toBe(200);
    return token.json<{ accessToken: string; refreshToken: string }>();
  }

  it('lets the extension use the API with its bearer token, from its own origin', async () => {
    const server = await start({ account: fakeAccount() });
    const { accessToken } = await connectExtension(server);
    const headers = {
      authorization: `Bearer ${accessToken}`,
      origin: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop',
    };
    const created = await server.inject({
      method: 'POST',
      url: '/api/v1/jobs',
      headers,
      payload: {
        title: 'SRE',
        company: 'Acme',
        url: 'https://acme.example/jobs/1',
        source: 'career-page',
      },
    });
    expect(created.statusCode).toBe(201);
    const lookup = await server.inject({
      method: 'GET',
      url: '/api/v1/jobs/lookup?url=https%3A%2F%2Facme.example%2Fjobs%2F1',
      headers,
    });
    expect(lookup.json<{ match: { kind: string } }>().match.kind).toBe('url');
  });

  it('never falls back to cookies when a bearer token is sent', async () => {
    const server = await start();
    for (const authorization of ['Bearer wrong', 'Bearer ', `Bearer ${'a'.repeat(43)}`]) {
      const response = await server.inject({
        method: 'GET',
        url: '/api/v1/jobs',
        headers: { ...signedIn, authorization },
      });
      expect(response.statusCode).toBe(401);
    }
  });

  it('mints connect codes only for cookie sessions from the web app', async () => {
    const server = await start();
    const { accessToken } = await connectExtension(server);
    const withBearer = await server.inject({
      method: 'POST',
      url: '/api/v1/extension/codes',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(withBearer.statusCode).toBe(401);
    const crossSite = await server.inject({
      method: 'POST',
      url: '/api/v1/extension/codes',
      headers: { ...signedIn, origin: 'https://evil.example' },
    });
    expect(crossSite.statusCode).toBe(403);
  });

  it('rejects a bad code and revokes on extension sign-out', async () => {
    const server = await start();
    const bad = await server.inject({
      method: 'POST',
      url: '/api/v1/extension/token',
      payload: { grantType: 'code', code: 'b'.repeat(43) },
    });
    expect(bad.statusCode).toBe(401);

    const { accessToken, refreshToken } = await connectExtension(server);
    const revoked = await server.inject({
      method: 'POST',
      url: '/api/v1/extension/revoke',
      headers: { origin: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop' },
      payload: { refreshToken },
    });
    expect(revoked.statusCode).toBe(204);
    const after = await server.inject({
      method: 'GET',
      url: '/api/v1/jobs',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(after.statusCode).toBe(401);
  });

  it('signs every extension out when the user signs out of the web app', async () => {
    const server = await start();
    const { accessToken } = await connectExtension(server);
    const signOut = await server.inject({
      method: 'POST',
      url: '/api/auth/sign-out',
      headers: signedIn,
      payload: {},
    });
    expect(signOut.statusCode).toBe(200);
    const after = await server.inject({
      method: 'GET',
      url: '/api/v1/jobs',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(after.statusCode).toBe(401);
  });
});
