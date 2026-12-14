import { browser } from 'wxt/browser';

import type { Services } from '../components/services.ts';
import { WEB_ORIGIN } from './env.ts';
import { activeTab, allowSite, readTab } from './page-reader.ts';
import { createPageApi, sendToBackground } from './popup-client.ts';

/** The real browser-backed services for the popup and side panel. */
export function createServices(surface: 'popup' | 'sidepanel'): Services {
  return {
    api: createPageApi(),
    readPage: async () => readTab(await activeTab()),
    allowSite,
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
