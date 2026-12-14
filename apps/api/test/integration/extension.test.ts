/** Extension token handoff against real Postgres and Redis (PROMPT.md §7.5, ADR 0011). */
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { extensionTokens, users } from '../../src/db/schema.ts';
import { type Api, connectExtension, EXTENSION_ORIGIN, signIn, startApi } from './harness.ts';

let api: Api;

beforeAll(async () => {
  api = await startApi();
});

afterAll(async () => {
  await api.close();
});

function token(payload: Record<string, string>) {
  return api.app.inject({
    method: 'POST',
    url: '/api/v1/extension/token',
    headers: { origin: EXTENSION_ORIGIN },
    payload,
  });
}

function listJobs(headers: Record<string, string>) {
  return api.app.inject({ method: 'GET', url: '/api/v1/jobs', headers });
}

describe('extension tokens', () => {
  it('connects with a one-time code and saves a job as the user', async () => {
    const user = await signIn(api);
    const extension = await connectExtension(api, user);
    const saved = await api.app.inject({
      method: 'POST',
      url: '/api/v1/jobs',
      headers: extension.headers,
      payload: {
        title: 'SRE',
        company: 'Acme',
        url: 'https://acme.example/sre',
        source: 'career-page',
      },
    });
    expect(saved.statusCode).toBe(201);
    const list = await listJobs(user.headers);
    expect(list.json<{ items: { title: string }[] }>().items.map((job) => job.title)).toEqual([
      'SRE',
    ]);
  });

  it('stores only hashes and refuses a code the second time', async () => {
    const user = await signIn(api);
    const code = await api.app.inject({
      method: 'POST',
      url: '/api/v1/extension/codes',
      headers: user.headers,
    });
    const { code: value } = code.json<{ code: string }>();
    expect((await token({ grantType: 'code', code: value })).statusCode).toBe(200);
    expect((await token({ grantType: 'code', code: value })).statusCode).toBe(401);

    const rows = await api.database.db
      .select({ tokenHash: extensionTokens.tokenHash })
      .from(extensionTokens)
      .where(eq(extensionTokens.userId, user.userId));
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => /^[\w-]{43}$/u.test(row.tokenHash))).toBe(true);
  });

  it('rotates refresh tokens and revokes the sign-in when one is reused', async () => {
    const user = await signIn(api);
    const extension = await connectExtension(api, user);
    const rotated = await token({ grantType: 'refresh', refreshToken: extension.refreshToken });
    expect(rotated.statusCode).toBe(200);
    const next = rotated.json<{ accessToken: string; refreshToken: string }>();

    const reuse = await token({ grantType: 'refresh', refreshToken: extension.refreshToken });
    expect(reuse.statusCode).toBe(401);
    expect(reuse.headers['content-type']).toContain('application/problem+json');
    expect((await listJobs({ authorization: `Bearer ${next.accessToken}` })).statusCode).toBe(401);
    expect(
      (await token({ grantType: 'refresh', refreshToken: next.refreshToken })).statusCode,
    ).toBe(401);
  });

  it('expires access tokens', async () => {
    const user = await signIn(api);
    const extension = await connectExtension(api, user);
    await api.database.db
      .update(extensionTokens)
      .set({ expiresAt: sql`now() - interval '1 second'` })
      .where(eq(extensionTokens.userId, user.userId));
    expect((await listJobs(extension.headers)).statusCode).toBe(401);
  });

  it('signs extensions out on extension sign-out and on web sign-out', async () => {
    const user = await signIn(api);
    const first = await connectExtension(api, user);
    const second = await connectExtension(api, user);

    const revoked = await api.app.inject({
      method: 'POST',
      url: '/api/v1/extension/revoke',
      headers: { origin: EXTENSION_ORIGIN },
      payload: { refreshToken: first.refreshToken },
    });
    expect(revoked.statusCode).toBe(204);
    expect((await listJobs(first.headers)).statusCode).toBe(401);
    expect((await listJobs(second.headers)).statusCode).toBe(200);

    const signOut = await api.app.inject({
      method: 'POST',
      url: '/api/auth/sign-out',
      headers: user.headers,
      payload: {},
    });
    expect(signOut.statusCode).toBe(200);
    expect((await listJobs(second.headers)).statusCode).toBe(401);
  });

  it('stops working for a deleted user', async () => {
    const user = await signIn(api);
    const extension = await connectExtension(api, user);
    await api.database.db
      .update(users)
      .set({ deletedAt: new Date() })
      .where(eq(users.id, user.userId));
    expect((await listJobs(extension.headers)).statusCode).toBe(401);
  });

  it('keeps the cookie CSRF check for web requests', async () => {
    const user = await signIn(api);
    const crossSite = await api.app.inject({
      method: 'POST',
      url: '/api/v1/jobs',
      headers: { ...user.headers, origin: EXTENSION_ORIGIN },
      payload: { title: 'x', company: 'y' },
    });
    expect(crossSite.statusCode).toBe(403);
  });
});

describe('job lookup', () => {
  it('finds exact and similar saved jobs', async () => {
    const user = await signIn(api);
    const extension = await connectExtension(api, user);
    await api.app.inject({
      method: 'POST',
      url: '/api/v1/jobs',
      headers: extension.headers,
      payload: {
        title: 'Sr. Data Engineer',
        company: 'Globex Pvt Ltd',
        url: 'https://globex.example/jobs/7?utm_source=x',
      },
    });
    const lookup = (query: string) =>
      api.app.inject({
        method: 'GET',
        url: `/api/v1/jobs/lookup?${query}`,
        headers: extension.headers,
      });

    const exact = await lookup('url=https%3A%2F%2Fglobex.example%2Fjobs%2F7');
    expect(exact.json()).toMatchObject({
      match: { kind: 'url', job: { title: 'Sr. Data Engineer' } },
    });
    const similar = await lookup('company=GLOBEX&title=Senior%20Data%20Engineer');
    expect(similar.json()).toMatchObject({ match: { kind: 'similar' } });
    const none = await lookup('company=Globex&title=Product%20Manager');
    expect(none.json()).toEqual({ match: null });
    expect((await lookup('company=Globex')).statusCode).toBe(400);
  });
});
