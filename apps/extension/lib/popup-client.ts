import { browser } from 'wxt/browser';

import { createExtensionApi } from './api.ts';
import { WEB_ORIGIN } from './env.ts';
import { NoConsentError, NotConnectedError, OfflineError } from './errors.ts';
import type { ExtensionRequest, FailureReason } from './protocol.ts';
import { tokenReplySchema } from './protocol.ts';
import { hasConsent } from './storage.ts';

export function sendToBackground(request: ExtensionRequest): Promise<unknown> {
  return browser.runtime.sendMessage(request);
}

function errorFor(reason: FailureReason): Error {
  if (reason === 'not-connected') return new NotConnectedError('Not connected');
  if (reason === 'no-consent') return new NoConsentError('Consent required');
  if (reason === 'offline') return new OfflineError('Offline');
  return new Error(`Background request failed: ${reason}`);
}

/**
 * The API as the popup and side panel use it: requests go straight to the API, and tokens come
 * from the background service worker, the only place that refreshes them.
 */
export function createPageApi() {
  return createExtensionApi({
    fetch: (input, init) => fetch(input, init),
    origin: WEB_ORIGIN,
    hasConsent,
    async accessToken(force) {
      const reply = tokenReplySchema.parse(await sendToBackground({ type: 'access-token', force }));
      if (reply.kind === 'token') return reply.token;
      throw errorFor(reply.reason);
    },
  });
}
