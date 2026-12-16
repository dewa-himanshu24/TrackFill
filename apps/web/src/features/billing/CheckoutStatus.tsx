import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { messages } from '../../i18n/messages.ts';
import { refreshAfterUpgrade } from './queries.ts';

const SLOW_MS = 60_000;

/**
 * Back from the provider's page. Paying here grants nothing: the page waits for the webhook to
 * make the user Pro (ADR 0021), polling through `activationQuery`.
 */
export function CheckoutStatus({ status, pro }: { status: 'done' | 'failed'; pro: boolean }) {
  const queryClient = useQueryClient();
  const [slow, setSlow] = useState(false);
  const wasPro = useRef(pro);

  useEffect(() => {
    if (status !== 'done' || pro) return undefined;
    const timer = setTimeout(() => {
      setSlow(true);
    }, SLOW_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [status, pro]);

  useEffect(() => {
    if (pro && !wasPro.current) void refreshAfterUpgrade(queryClient);
    wasPro.current = pro;
  }, [pro, queryClient]);

  if (status === 'failed') {
    return (
      <p
        role="alert"
        className="mt-4 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-900"
      >
        {messages.billing.failed}
      </p>
    );
  }
  const text = pro
    ? messages.billing.activated
    : slow
      ? messages.billing.slow
      : messages.billing.activating;
  return (
    <p
      role="status"
      className="mt-4 rounded-md border border-brand-200 bg-brand-50 p-4 text-sm text-brand-900"
    >
      {text}
    </p>
  );
}
