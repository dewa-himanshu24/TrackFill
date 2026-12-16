import type { BillingSummary } from '@trackfill/shared';
import { useState } from 'react';

import { Button } from '../../components/Button.tsx';
import { useToasts } from '../../components/toast-context.ts';
import { formatDate } from '../../i18n/format.ts';
import { messages } from '../../i18n/messages.ts';
import { useCancelRenewal } from './queries.ts';

type Subscription = NonNullable<BillingSummary['subscription']>;

function periodNote(subscription: Subscription): string | null {
  const end = subscription.currentPeriodEnd;
  if (end === null) return null;
  const date = formatDate(end);
  if (subscription.kind === 'pass') return messages.billing.ends(date);
  if (subscription.cancelAtPeriodEnd) return messages.billing.cancelling(date);
  if (subscription.status === 'pending' || subscription.status === 'halted') {
    return messages.billing.paymentTrouble(date);
  }
  return messages.billing.renews(date);
}

function CancelRenewal() {
  const [confirming, setConfirming] = useState(false);
  const cancel = useCancelRenewal();
  const toasts = useToasts();
  if (!confirming) {
    return (
      <Button
        className="mt-4"
        onClick={() => {
          setConfirming(true);
        }}
      >
        {messages.billing.cancel}
      </Button>
    );
  }
  return (
    <div
      role="alertdialog"
      aria-label={messages.billing.cancel}
      className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-4"
    >
      <p className="text-sm text-slate-800">{messages.billing.confirmCancel}</p>
      <div className="mt-3 flex gap-2">
        <Button
          variant="danger"
          disabled={cancel.isPending}
          onClick={() => {
            cancel.mutate(undefined, {
              onSuccess: () => {
                toasts.show(messages.billing.cancelled);
              },
              onError: () => {
                toasts.show(messages.billing.cancelFailed, 'error');
              },
              onSettled: () => {
                setConfirming(false);
              },
            });
          }}
        >
          {cancel.isPending ? messages.billing.cancelPending : messages.billing.cancel}
        </Button>
        <Button
          onClick={() => {
            setConfirming(false);
          }}
        >
          {messages.billing.keep}
        </Button>
      </div>
    </div>
  );
}

/** The plan, what pays for it, and the free plan's usage. */
export function CurrentPlan({ summary }: { summary: BillingSummary }) {
  const subscription = summary.plan === 'pro' ? summary.subscription : null;
  const note = subscription === null ? null : periodNote(subscription);
  const renewing = subscription?.kind === 'subscription' && !subscription.cancelAtPeriodEnd;
  return (
    <section aria-labelledby="plan-heading" className="rounded-2xl bg-badge p-6 shadow-pass">
      <h2 id="plan-heading" className="text-lg font-semibold">
        {messages.billing.currentPlan(
          summary.plan === 'pro' ? messages.billing.pro : messages.billing.free,
        )}
      </h2>
      {note === null ? null : <p className="mt-2 text-sm text-slate-700">{note}</p>}
      {summary.activeJobs === null ? null : (
        <div className="mt-3">
          <p className="text-sm font-medium text-slate-800">
            {messages.billing.usage(summary.activeJobs.count, summary.activeJobs.limit)}
          </p>
          <UsageMeter count={summary.activeJobs.count} limit={summary.activeJobs.limit} />
          <p className="mt-1 text-xs text-slate-600">{messages.billing.usageHint}</p>
        </div>
      )}
      {renewing ? <CancelRenewal /> : null}
    </section>
  );
}

/** Fills toward the free limit: blue below it, amber at it, red once jobs are over it (read-only). */
function UsageMeter({ count, limit }: { count: number; limit: number }) {
  let fill = 'bg-brand-600';
  if (count > limit) fill = 'bg-stage-rejected';
  else if (count === limit) fill = 'bg-stage-assessment';
  const percent = Math.min(100, Math.round((count / limit) * 100));
  return (
    <div
      role="meter"
      aria-valuemin={0}
      aria-valuemax={limit}
      aria-valuenow={count}
      aria-label={messages.billing.usage(count, limit)}
      className="mt-2 h-2 w-full max-w-sm overflow-hidden rounded-full bg-ink/10"
    >
      <div className={`h-full rounded-full ${fill}`} style={{ width: `${String(percent)}%` }} />
    </div>
  );
}
