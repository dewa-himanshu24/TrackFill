import { looksLikeApplicationForm } from '@trackfill/parsers';
import { browser } from 'wxt/browser';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { createShadowRootUi } from 'wxt/utils/content-script-ui/shadow-root';
import { defineContentScript } from 'wxt/utils/define-content-script';

import { createFillButton, FILL_BUTTON_CSS } from '../lib/autofill/fill-button.ts';
import { isVisible } from '../lib/autofill/filler.ts';
import { fillableUrl } from '../lib/autofill/fill-tab.ts';

/** How long to watch a page for a form that renders late (single-page ATS apps). */
const WATCH_MS = 15_000;

/**
 * The floating Fill button (ADR 0016). Registered at runtime, only for the sites the user turned
 * it on for (`lib/autofill/fill-sites.ts`), so `matches` is empty and adds no host permission. It
 * shows only on pages that look like an application form, and reads nothing until it is clicked.
 */
export default defineContentScript({
  matches: [],
  registration: 'runtime',
  runAt: 'document_idle',
  main(ctx) {
    if (!fillableUrl(location.href)) return;
    let mounted = false;
    const check = () => {
      if (mounted || !looksLikeApplicationForm(document, isVisible)) return;
      mounted = true;
      observer.disconnect();
      void mount(ctx);
    };
    let pending: number | undefined;
    const observer = new MutationObserver(() => {
      if (pending !== undefined) return;
      pending = ctx.setTimeout(() => {
        pending = undefined;
        check();
      }, 500);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    ctx.setTimeout(() => {
      observer.disconnect();
    }, WATCH_MS);
    ctx.onInvalidated(() => {
      observer.disconnect();
    });
    check();
  },
});

async function mount(ctx: ContentScriptContext) {
  const ui = await createShadowRootUi(ctx, {
    name: 'trackfill-fill',
    position: 'inline',
    anchor: 'body',
    append: 'last',
    css: FILL_BUTTON_CSS,
    onMount(container) {
      container.append(
        createFillButton({ document, send: (request) => browser.runtime.sendMessage(request) })
          .root,
      );
    },
  });
  ui.mount();
}
