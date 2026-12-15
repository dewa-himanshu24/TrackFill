import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';

import { fillableUrl } from '../lib/autofill/fill-tab.ts';
import { fillDocument, type FillPayload } from '../lib/autofill/filler.ts';

/**
 * Injected into each frame by "Fill this form" (ADR 0016). Defines the fill function in the
 * extension's isolated world; page scripts can't see it or the profile it is given. LinkedIn frames
 * are refused here too, whatever page they are embedded in.
 */
export default defineUnlistedScript(() => {
  globalThis.__trackfillFill = (payload: FillPayload) =>
    fillableUrl(location.href) ? fillDocument(document, payload) : null;
});
