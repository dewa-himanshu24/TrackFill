import { useState } from 'react';

import { messages } from '../lib/messages.ts';
import { useServices } from './services.ts';
import { Button, Notice } from './ui.tsx';

/** Not connected yet: send the user to the web app's connect page (ADR 0011). */
export function ConnectScreen() {
  const services = useServices();
  const [opened, setOpened] = useState(false);
  return (
    <section aria-labelledby="connect-title" className="space-y-3">
      <h2 id="connect-title" className="text-base font-semibold">
        {messages.connect.title}
      </h2>
      <p className="text-sm text-slate-700">{messages.connect.body}</p>
      <Button
        variant="primary"
        onClick={() => {
          setOpened(true);
          void services.openTab(`${services.webOrigin}/connect-extension`);
        }}
      >
        {messages.connect.button}
      </Button>
      {opened ? <Notice tone="info">{messages.connect.waiting}</Notice> : null}
    </section>
  );
}
