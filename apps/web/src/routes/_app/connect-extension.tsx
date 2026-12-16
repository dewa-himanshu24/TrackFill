import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';

import { Button } from '../../components/Button.tsx';
import { webEnv } from '../../env.ts';
import {
  type ConnectOutcome,
  externalRuntime,
  sendConnectCode,
} from '../../features/extension/connect.ts';
import { messages } from '../../i18n/messages.ts';
import { useApi } from '../../lib/api-context.ts';

export const Route = createFileRoute('/_app/connect-extension')({
  component: ConnectExtensionPage,
});

type Status =
  | { readonly kind: 'idle' | 'working' }
  | { readonly kind: 'done'; readonly outcome: ConnectOutcome };

function outcomeMessage(outcome: ConnectOutcome): string {
  if (outcome.ok) return messages.connectExtension.connected;
  if (outcome.reason === 'not-installed') return messages.connectExtension.notInstalled;
  if (outcome.reason === 'no-consent') return messages.connectExtension.noConsent;
  return messages.connectExtension.failed;
}

/** Connects the extension: the user clicks, the page gets a one-time code and hands it over. */
function ConnectExtensionPage() {
  const api = useApi();
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  async function connect() {
    setStatus({ kind: 'working' });
    try {
      const { code } = await api.createExtensionCode();
      const outcome = await sendConnectCode(externalRuntime(), webEnv.VITE_EXTENSION_IDS, code);
      setStatus({ kind: 'done', outcome });
    } catch {
      setStatus({ kind: 'done', outcome: { ok: false, reason: 'exchange-failed' } });
    }
  }

  const outcome = status.kind === 'done' ? status.outcome : undefined;
  return (
    <main className="mx-auto max-w-lg p-6">
      <h1 className="text-2xl font-bold tracking-tight text-ink">
        {messages.connectExtension.title}
      </h1>
      <p className="mt-2 text-slate-600">{messages.connectExtension.lead}</p>
      {outcome === undefined ? null : (
        <p
          role={outcome.ok ? 'status' : 'alert'}
          className={`mt-4 rounded-md p-3 text-sm ${outcome.ok ? 'bg-brand-50 text-brand-900' : 'bg-red-50 text-red-900'}`}
        >
          {outcomeMessage(outcome)}
        </p>
      )}
      {outcome?.ok === true ? null : (
        <Button
          variant="primary"
          className="mt-6"
          disabled={status.kind === 'working'}
          onClick={() => void connect()}
        >
          {status.kind === 'working'
            ? messages.connectExtension.connecting
            : messages.connectExtension.connect}
        </Button>
      )}
      <p className="mt-4 text-xs text-slate-600">{messages.connectExtension.note}</p>
    </main>
  );
}
