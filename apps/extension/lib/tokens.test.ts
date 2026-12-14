import { describe, expect, it } from 'vitest';

import { json, memoryStore, scriptedFetch, SECRET, sentBody, tokens } from '../testing/fakes.ts';
import { NoConsentError, NotConnectedError, OfflineError } from './errors.ts';
import { createTokenManager } from './tokens.ts';

const ORIGIN = 'http://localhost:5173';

function manager(fetchFn: typeof fetch, stored = tokens(), consent = true) {
  const store = memoryStore<ReturnType<typeof tokens> | null>(stored);
  const tokenManager = createTokenManager({
    fetch: fetchFn,
    origin: ORIGIN,
    tokens: store,
    hasConsent: () => Promise.resolve(consent),
  });
  return { store, tokenManager };
}

describe('token manager', () => {
  it('connects with a code only after consent', async () => {
    const fresh = tokens({ accessToken: SECRET('n') });
    const { fetch, calls } = scriptedFetch(json(200, fresh));
    const { store, tokenManager } = manager(fetch, tokens());
    await tokenManager.connect(SECRET('c'));
    expect(store.value).toEqual(fresh);
    expect(calls[0]?.url).toBe(`${ORIGIN}/api/v1/extension/token`);
    expect(sentBody(calls[0])).toEqual({
      grantType: 'code',
      code: SECRET('c'),
    });
    expect(calls[0]?.init?.credentials).toBe('omit');

    const refused = manager(scriptedFetch().fetch, tokens(), false);
    await expect(refused.tokenManager.connect(SECRET('c'))).rejects.toThrow(NoConsentError);
  });

  it('returns a fresh access token without calling the server', async () => {
    const { fetch, calls } = scriptedFetch();
    const { tokenManager } = manager(fetch);
    expect(await tokenManager.accessToken()).toBe(SECRET('a'));
    expect(calls).toHaveLength(0);
  });

  it('refreshes once for concurrent callers when the token is about to expire', async () => {
    const next = tokens({ accessToken: SECRET('b'), refreshToken: SECRET('s') });
    const { fetch, calls } = scriptedFetch(json(200, next));
    const { store, tokenManager } = manager(
      fetch,
      tokens({ accessTokenExpiresAt: new Date(Date.now() + 10_000).toISOString() }),
    );
    const [first, second] = await Promise.all([
      tokenManager.accessToken(),
      tokenManager.accessToken(),
    ]);
    expect([first, second]).toEqual([SECRET('b'), SECRET('b')]);
    expect(calls).toHaveLength(1);
    expect(store.value?.refreshToken).toBe(SECRET('s'));
  });

  it('forgets the tokens when the server refuses the refresh', async () => {
    const { fetch } = scriptedFetch(json(401, { type: 'x', title: 'no', status: 401 }));
    const { store, tokenManager } = manager(fetch);
    await expect(tokenManager.accessToken(true)).rejects.toThrow(NotConnectedError);
    expect(store.value).toBeNull();
  });

  it('keeps the tokens when offline', async () => {
    const { fetch } = scriptedFetch(new TypeError('Failed to fetch'), json(503, {}));
    const { store, tokenManager } = manager(fetch);
    await expect(tokenManager.accessToken(true)).rejects.toThrow(OfflineError);
    await expect(tokenManager.accessToken(true)).rejects.toThrow(OfflineError);
    expect(store.value).not.toBeNull();
  });

  it('is not connected without tokens', async () => {
    const { tokenManager } = manager(scriptedFetch().fetch, null as never);
    await expect(tokenManager.accessToken()).rejects.toThrow(NotConnectedError);
  });

  it('revokes and forgets on disconnect, even offline', async () => {
    const online = scriptedFetch(new Response(null, { status: 204 }));
    const first = manager(online.fetch);
    await first.tokenManager.disconnect();
    expect(first.store.value).toBeNull();
    expect(sentBody(online.calls[0])).toEqual({ refreshToken: SECRET('r') });

    const offline = manager(scriptedFetch(new TypeError('offline')).fetch);
    await offline.tokenManager.disconnect();
    expect(offline.store.value).toBeNull();
    await offline.tokenManager.disconnect(); // already disconnected: nothing to do
  });
});
