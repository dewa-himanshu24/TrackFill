import { findSite, hostPatterns, SITES } from '@trackfill/parsers';
import { browser } from 'wxt/browser';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import {
  createShadowRootUi,
  type ShadowRootContentScriptUi,
} from 'wxt/utils/content-script-ui/shadow-root';
import { defineContentScript } from 'wxt/utils/define-content-script';

import { BOARD_BUTTON_CSS, createBoardButton } from '../lib/board-button.ts';

/**
 * In-page Save button, only on boards whose registry entry allows it (PROMPT.md §3.3). LinkedIn is
 * never matched: its entry has `inPageUi: false`, so it isn't in these patterns at all.
 */
export default defineContentScript({
  matches: hostPatterns(SITES.filter((site) => site.inPageUi)),
  runAt: 'document_idle',
  main(ctx) {
    const site = findSite(new URL(location.href));
    if (site?.inPageUi !== true) return;
    let mounted: { ui: ShadowRootContentScriptUi<() => void> } | undefined;

    async function update() {
      mounted?.ui.remove();
      mounted = undefined;
      if (site?.isJobPage(new URL(location.href)) !== true) return;
      const ui = await mountButton(ctx, site);
      mounted = { ui };
    }

    // Boards are single-page apps: re-check on every URL change, and clean up on unload.
    ctx.addEventListener(window, 'wxt:locationchange', () => void update());
    void update();
  },
});

function mountButton(ctx: ContentScriptContext, site: NonNullable<ReturnType<typeof findSite>>) {
  return createShadowRootUi<() => void>(ctx, {
    name: 'trackfill-save',
    position: 'inline',
    anchor: 'body',
    append: 'last',
    css: BOARD_BUTTON_CSS,
    onMount(container) {
      const button = createBoardButton({
        site,
        document,
        location: () => location.href,
        send: (request) => browser.runtime.sendMessage(request),
      });
      container.append(button.root);
      return button.watchApplyButton();
    },
    onRemove(stopWatching) {
      stopWatching?.();
    },
  }).then((ui) => {
    ui.mount();
    return ui;
  });
}
