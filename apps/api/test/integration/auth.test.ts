import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type Api, signIn, startApi, WEB_ORIGIN } from './harness.ts';

let api: Api;

beforeAll(async () => {
  api = await startApi();
});

afterAll(async () => {
  await api.close();
});

describe('sessions', () => {
  it('signs in with an HTTP-only cookie and returns the current user', async () => {
    const response = await api.app.inject({
      method: 'POST',
      url: '/api/v1/test/sign-in',
      headers: { origin: WEB_ORIGIN },
      payload: { name: 'Asha Rao', email: 'asha.rao@example.com' },
    });
    expect(response.statusCode).toBe(201);
    const sessionCookie = response.cookies.find((cookie) => cookie.name.includes('session_token'));
    expect(sessionCookie).toMatchObject({ httpOnly: true, sameSite: 'Lax' });
    // Sessions last 7 days; a past expiry would make browsers drop the cookie at once.
    const expires = (sessionCookie as { expires?: Date } | undefined)?.expires;
    const days = ((expires?.getTime() ?? 0) - Date.now()) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThanOrEqual(7);

    const cookie = response.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    const me = await api.app.inject({ method: 'GET', url: '/api/v1/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({
      name: 'Asha Rao',
      email: 'asha.rao@example.com',
      country: 'IN',
      timezone: 'Asia/Kolkata',
      plan: 'free',
    });
  });

  it('signs the same email in as the same user', async () => {
    const email = `${crypto.randomUUID()}@example.com`;
    const signInAs = async () =>
      (
        await api.app.inject({
          method: 'POST',
          url: '/api/v1/test/sign-in',
          headers: { origin: WEB_ORIGIN },
          payload: { email },
        })
      ).json<{ userId: string }>().userId;
    expect(await signInAs()).toBe(await signInAs());
  });

  it('advertises test sign-in and no Google client', async () => {
    const response = await api.app.inject({ method: 'GET', url: '/api/v1/auth/providers' });
    expect(response.json()).toEqual({ google: false, testSignIn: true });
  });

  it('creates users with UUIDv7 ids', async () => {
    const user = await signIn(api);
    expect(user.userId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
    );
  });

  it("serves Better Auth's session endpoint under /api/auth", async () => {
    const user = await signIn(api, 'Session Check');
    const response = await api.app.inject({
      method: 'GET',
      url: '/api/auth/get-session',
      headers: user.headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ user: { id: user.userId, name: 'Session Check' } });
  });

  it('ends the session on sign-out', async () => {
    const user = await signIn(api);
    const signOut = await api.app.inject({
      method: 'POST',
      url: '/api/auth/sign-out',
      headers: { ...user.headers, 'content-type': 'application/json' },
      payload: {},
    });
    expect(signOut.statusCode).toBe(200);

    const me = await api.app.inject({ method: 'GET', url: '/api/v1/me', headers: user.headers });
    expect(me.statusCode).toBe(401);
  });

  it('rejects a forged session cookie', async () => {
    const response = await api.app.inject({
      method: 'GET',
      url: '/api/v1/me',
      headers: { cookie: 'better-auth.session_token=forged.value' },
    });
    expect(response.statusCode).toBe(401);
  });

  it('reports that Google sign-in is not configured instead of failing', async () => {
    const response = await api.app.inject({
      method: 'POST',
      url: '/api/auth/sign-in/social',
      headers: { origin: WEB_ORIGIN, 'content-type': 'application/json' },
      payload: { provider: 'google', callbackURL: '/' },
    });
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    expect(response.statusCode).toBeLessThan(500);
  });
});

describe('readiness', () => {
  it('is ready when Postgres and Redis answer', async () => {
    const response = await api.app.inject({ method: 'GET', url: '/readyz' });
    expect(response.json()).toEqual({ status: 'ok', checks: { database: 'ok', redis: 'ok' } });
  });
});
