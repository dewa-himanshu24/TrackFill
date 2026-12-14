import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';

import { createExtensionApi } from '../lib/api.ts';
import { createBackgroundHandlers } from '../lib/background-handlers.ts';
import { WEB_ORIGIN } from '../lib/env.ts';
import { requestSchema } from '../lib/protocol.ts';
import { hasConsent, queueItem, tokensItem } from '../lib/storage.ts';
import { createTokenManager } from '../lib/tokens.ts';

const FLUSH_ALARM = 'flush-queue';

/** Stateless service worker (PROMPT.md §5.4): everything it knows is in `chrome.storage`. */
export default defineBackground(() => {
  const fetchFn: typeof fetch = (input, init) => fetch(input, init);
  const tokens = createTokenManager({
    fetch: fetchFn,
    origin: WEB_ORIGIN,
    tokens: tokensItem,
    hasConsent,
  });
  const api = createExtensionApi({
    fetch: fetchFn,
    origin: WEB_ORIGIN,
    hasConsent,
    accessToken: (force) => tokens.accessToken(force),
  });
  const handlers = createBackgroundHandlers({
    tokens,
    api,
    queue: queueItem,
    webOrigin: WEB_ORIGIN,
  });

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== browser.runtime.id) return false;
    const request = requestSchema.safeParse(message);
    if (!request.success) return false;
    void handlers.handle(request.data).then(sendResponse);
    return true;
  });

  // The web app's connect page hands over a one-time code (ADR 0011).
  browser.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
    void handlers.handleExternal(message, sender.origin).then(sendResponse);
    return true;
  });

  // Periodic sync of saves queued while offline.
  void browser.alarms.create(FLUSH_ALARM, { periodInMinutes: 5 });
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === FLUSH_ALARM) void handlers.handle({ type: 'flush-queue' });
  });
});
