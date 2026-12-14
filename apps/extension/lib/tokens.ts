import { type ExtensionTokens, extensionTokensSchema } from '@trackfill/shared';

import { NoConsentError, NotConnectedError, OfflineError } from './errors.ts';
import type { Store } from './storage.ts';

export interface TokenManagerDependencies {
  readonly fetch: typeof fetch;
  readonly origin: string;
  readonly tokens: Store<ExtensionTokens | null>;
  readonly hasConsent: () => Promise<boolean>;
  readonly now?: () => number;
}

/** Refresh this long before the access token expires, so a request never starts with a dead one. */
const REFRESH_MARGIN_MS = 30_000;

async function post(
  deps: TokenManagerDependencies,
  path: string,
  body: unknown,
): Promise<Response> {
  try {
    return await deps.fetch(`${deps.origin}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
    });
  } catch {
    throw new OfflineError('Could not reach TrackFill');
  }
}

async function grant(deps: TokenManagerDependencies, body: unknown): Promise<ExtensionTokens> {
  const response = await post(deps, '/api/v1/extension/token', body);
  if (response.status === 400 || response.status === 401) {
    throw new NotConnectedError('The connection was refused');
  }
  if (!response.ok) throw new OfflineError(`Token request failed: ${String(response.status)}`);
  const tokens = extensionTokensSchema.parse(await response.json());
  await deps.tokens.setValue(tokens);
  return tokens;
}

/**
 * The extension's tokens (ADR 0011). Runs only in the background service worker, so refreshes are
 * never made twice at once: a second use of the same refresh token would revoke the sign-in.
 */
export function createTokenManager(deps: TokenManagerDependencies) {
  const now = deps.now ?? Date.now;
  let refreshing: Promise<string> | undefined;

  async function refresh(): Promise<string> {
    const current = await deps.tokens.getValue();
    if (current === null) throw new NotConnectedError('Not connected');
    try {
      return (await grant(deps, { grantType: 'refresh', refreshToken: current.refreshToken }))
        .accessToken;
    } catch (error) {
      if (error instanceof NotConnectedError) await deps.tokens.setValue(null);
      throw error;
    }
  }

  return {
    /** Connects with a one-time code from the web app. */
    async connect(code: string): Promise<void> {
      if (!(await deps.hasConsent())) throw new NoConsentError('Consent required');
      await grant(deps, { grantType: 'code', code });
    },

    /** A usable access token, refreshed when it is about to expire or `force` is set. */
    async accessToken(force = false): Promise<string> {
      const current = await deps.tokens.getValue();
      if (current === null) throw new NotConnectedError('Not connected');
      const fresh = Date.parse(current.accessTokenExpiresAt) - now() > REFRESH_MARGIN_MS;
      if (fresh && !force) return current.accessToken;
      refreshing ??= refresh().finally(() => {
        refreshing = undefined;
      });
      return refreshing;
    },

    /** Signs the extension out: revokes its sign-in on the server (best effort) and forgets it. */
    async disconnect(): Promise<void> {
      const current = await deps.tokens.getValue();
      await deps.tokens.setValue(null);
      if (current === null) return;
      try {
        await post(deps, '/api/v1/extension/revoke', { refreshToken: current.refreshToken });
      } catch {
        // Offline: the refresh token still expires on its own, and it is gone from this device.
      }
    },
  };
}

export type TokenManager = ReturnType<typeof createTokenManager>;
