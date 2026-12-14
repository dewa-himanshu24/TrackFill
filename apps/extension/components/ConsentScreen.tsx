import { useState } from 'react';

import { messages } from '../lib/messages.ts';
import { CONSENT_VERSION, consentItem } from '../lib/storage.ts';
import { Button, Notice } from './ui.tsx';

/** In-extension consent before any data is sent (PROMPT.md §5.4, Chrome Web Store policy). */
export function ConsentScreen() {
  const [declined, setDeclined] = useState(false);
  return (
    <section aria-labelledby="consent-title" className="space-y-3">
      <h2 id="consent-title" className="text-base font-semibold">
        {messages.consent.title}
      </h2>
      <p className="text-sm text-slate-700">{messages.consent.body}</p>
      <p className="text-sm text-slate-700">{messages.consent.never}</p>
      {declined ? <Notice tone="info">{messages.consent.declined}</Notice> : null}
      <div className="flex gap-2">
        <Button
          variant="primary"
          onClick={() =>
            void consentItem.setValue({
              version: CONSENT_VERSION,
              acceptedAt: new Date().toISOString(),
            })
          }
        >
          {messages.consent.accept}
        </Button>
        <Button
          onClick={() => {
            setDeclined(true);
          }}
        >
          {messages.consent.decline}
        </Button>
      </div>
    </section>
  );
}
