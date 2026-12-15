import { browser } from 'wxt/browser';

import type { Services } from '../components/services.ts';
import { fillButtonSites, setFillButtonSite } from './autofill/fill-sites.ts';
import { fillableUrl } from './autofill/fill-tab.ts';
import { WEB_ORIGIN } from './env.ts';
import { activeTab, allowSite, readTab } from './page-reader.ts';
import { fillReplySchema } from './protocol.ts';
import { createPageApi, sendToBackground } from './popup-client.ts';

/** The real browser-backed services for the popup and side panel. */
export function createServices(surface: 'popup' | 'sidepanel'): Services {
  return {
    api: createPageApi(),
    readPage: async () => readTab(await activeTab()),
    async fillForm() {
      const tab = await activeTab();
      if (tab.id === undefined) return { kind: 'unsupported' };
      return fillReplySchema.parse(await sendToBackground({ type: 'fill-form', tabId: tab.id }));
    },
    allowSite,
    fillButton: {
      async site() {
        const url = (await activeTab()).url;
        if (!fillableUrl(url) || url === undefined) return null;
        const origin = new URL(url).origin;
        return { origin, enabled: (await fillButtonSites(browser.scripting)).includes(origin) };
      },
      async set(origin, enabled) {
        if (enabled && !(await allowSite(origin))) return false;
        await setFillButtonSite(browser.scripting, origin, enabled);
        return true;
      },
    },
    background: sendToBackground,
    async openTab(url) {
      await browser.tabs.create({ url });
    },
    openSidePanel:
      surface === 'popup' && 'sidePanel' in browser
        ? async () => {
            const window = await browser.windows.getCurrent();
            if (window.id !== undefined) await browser.sidePanel.open({ windowId: window.id });
            globalThis.close();
          }
        : undefined,
    webOrigin: WEB_ORIGIN,
  };
}
