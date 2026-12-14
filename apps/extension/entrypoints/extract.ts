import { parseJobPage } from '@trackfill/parsers';
import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';

/**
 * Run once in the page's isolated world by `scripting.executeScript` when the user opens the popup
 * or clicks "Read this page". Reads the DOM, returns the parse, and changes nothing.
 */
export default defineUnlistedScript(() =>
  parseJobPage(document, {
    url: location.href,
    selection: globalThis.getSelection()?.toString(),
  }),
);
