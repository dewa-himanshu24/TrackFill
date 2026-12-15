/** Wires reminder checks to Chrome notifications (ADR 0019). */
import { browser } from 'wxt/browser';

import type { ExtensionApi } from './api.ts';
import { checkReminders, notificationTarget } from './reminders.ts';

/** Registers the click and startup listeners; returns the check for the alarm to run. */
export function registerReminderNotifications(
  api: ExtensionApi,
  webOrigin: string,
): () => Promise<unknown> {
  const showReminders = () =>
    checkReminders({
      api,
      notify: async (id, options) => {
        await browser.notifications.create(id, {
          type: 'basic',
          iconUrl: browser.runtime.getURL('/notification-icon.png'),
          ...options,
        });
      },
      // A failed check changes nothing on the server; the next alarm (15 minutes) tries again.
    }).catch(() => undefined);

  browser.notifications.onClicked.addListener((id) => {
    const target = notificationTarget(id, webOrigin);
    if (target === undefined) return;
    void browser.tabs.create({ url: target });
    void browser.notifications.clear(id);
  });
  browser.runtime.onStartup.addListener(() => {
    void showReminders();
  });
  return showReminders;
}
