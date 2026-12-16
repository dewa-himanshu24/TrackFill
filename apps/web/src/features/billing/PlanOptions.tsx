import { type BillingOption, type BillingSummary, PRICES } from '@trackfill/shared';

import { Button } from '../../components/Button.tsx';
import { formatMoney } from '../../i18n/format.ts';
import { messages } from '../../i18n/messages.ts';
import { useCheckout } from './queries.ts';

/** Which options a user may buy now: a pass extends a pass; nothing is sold over a subscription. */
function buyable(summary: BillingSummary): ReadonlySet<BillingOption> {
  if (summary.plan === 'free') return new Set(['monthly', 'pass', 'yearly']);
  return summary.subscription?.kind === 'pass' ? new Set(['pass']) : new Set();
}

/** Prices for the user's country, with checkout where it's offered (ADR 0021). */
export function PlanOptions({ summary }: { summary: BillingSummary }) {
  const checkout = useCheckout();
  const allowed = buyable(summary);
  const options = PRICES[summary.country].filter((option) => allowed.has(option.option));
  if (options.length === 0) return null;
  return (
    <section aria-labelledby="plans-heading" className="mt-6">
      <h2 id="plans-heading" className="text-lg font-semibold">
        {messages.billing.plansHeading}
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        {summary.plan === 'pro' ? messages.billing.passNote : messages.billing.plansLead}
      </p>
      {checkout.isError ? (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {messages.billing.checkoutFailed}
        </p>
      ) : null}
      <ul className="mt-4 grid gap-4 sm:grid-cols-3">
        {options.map(({ option, price, available }) => {
          const text = messages.billing.options[option];
          return (
            <li key={option} className="flex flex-col rounded-lg border border-slate-200 p-4">
              <h3 className="font-medium text-slate-900">{text.name}</h3>
              <p className="mt-2 text-2xl font-semibold text-slate-900">
                {formatMoney(price)}{' '}
                <span className="text-sm font-normal text-slate-600">{text.per}</span>
              </p>
              <p className="mt-1 flex-1 text-sm text-slate-600">{text.note}</p>
              {available ? (
                <Button
                  variant="primary"
                  className="mt-4"
                  disabled={checkout.isPending}
                  onClick={() => {
                    checkout.mutate(option);
                  }}
                >
                  {checkout.isPending && checkout.variables === option
                    ? messages.billing.redirecting
                    : messages.billing.choose(text.name)}
                </Button>
              ) : (
                <p className="mt-4 text-sm font-medium text-slate-700">
                  {messages.billing.comingSoon}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
