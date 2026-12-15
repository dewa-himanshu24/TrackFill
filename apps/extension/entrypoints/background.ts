import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';

import { createExtensionApi } from '../lib/api.ts';
import { chromeFillPorts } from '../lib/autofill/chrome-ports.ts';
import { forgetFillButtonSites } from '../lib/autofill/fill-sites.ts';
import { createBackgroundHandlers } from '../lib/background-handlers.ts';
import { WEB_ORIGIN } from '../lib/env.ts';
import { requestSchema } from '../lib/protocol.ts';
import { registerReminderNotifications } from '../lib/reminder-notifications.ts';
import { REMINDER_ALARM, REMINDER_CHECK_MINUTES } from '../lib/reminders.ts';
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
    fill: {
      ...chromeFillPorts,
      tabUrl: async (tabId) => (await browser.tabs.get(tabId)).url,
    },
  });

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== browser.runtime.id) return false;
    const request = requestSchema.safeParse(message);
    if (!request.success) return false;
    void handlers.handle(request.data, sender).then(sendResponse);
    return true;
  });

  // The web app's connect page hands over a one-time code (ADR 0011).
  browser.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
    void handlers.handleExternal(message, sender.origin).then(sendResponse);
    return true;
  });

  // A site whose permission the user removed loses its Fill button too.
  browser.permissions.onRemoved.addListener((removed) => {
    void forgetFillButtonSites(browser.scripting, removed.origins ?? []);
  });

  const showReminders = registerReminderNotifications(api, WEB_ORIGIN);

  // Periodic sync of saves queued while offline, and the reminder check.
  void browser.alarms.create(FLUSH_ALARM, { periodInMinutes: 5 });
  void browser.alarms.create(REMINDER_ALARM, { periodInMinutes: REMINDER_CHECK_MINUTES });
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === FLUSH_ALARM) void handlers.handle({ type: 'flush-queue' });
    if (alarm.name === REMINDER_ALARM) void showReminders();
  });
});
