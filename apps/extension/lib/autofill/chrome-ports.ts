/** The browser side of `FillPorts`: inject the filler into every frame and call it. */
import { browser } from 'wxt/browser';

import type { FillPorts } from './fill-tab.ts';
import type { FillPayload, FrameReport } from './filler.ts';

/** The function `entrypoints/autofill.ts` leaves in each frame's isolated world. */
declare global {
  var __trackfillFill: ((payload: FillPayload) => FrameReport | null) | undefined;
}

export const chromeFillPorts: FillPorts = {
  async run(tabId, payload) {
    const target = { tabId, allFrames: true };
    // Frames the extension can't reach are skipped by Chrome; the rest get the filler.
    await browser.scripting.executeScript({ target, files: ['/autofill.js'] });
    const results = await browser.scripting.executeScript({
      target,
      func: (data: FillPayload) => globalThis.__trackfillFill?.(data) ?? null,
      args: [payload],
    });
    return results.map((result) => result.result ?? null);
  },
  canReach: (origin) => browser.permissions.contains({ origins: [`${origin}/*`] }),
};
