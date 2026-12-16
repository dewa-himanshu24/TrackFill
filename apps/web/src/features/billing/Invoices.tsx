import { useQuery } from '@tanstack/react-query';

import { ErrorState, LoadingState } from '../../components/states.tsx';
import { formatDate, formatMoney } from '../../i18n/format.ts';
import { messages } from '../../i18n/messages.ts';
import { useApi } from '../../lib/api-context.ts';
import { invoicesQuery } from './queries.ts';

/** Paid invoices, fetched live from the provider; nothing is stored here (ADR 0021). */
export function Invoices() {
  const api = useApi();
  const invoices = useQuery(invoicesQuery(api));
  return (
    <section aria-labelledby="invoices-heading" className="mt-8">
      <h2 id="invoices-heading" className="text-lg font-semibold">
        {messages.billing.invoicesHeading}
      </h2>
      {invoices.isPending ? <LoadingState /> : null}
      {invoices.isError ? <ErrorState onRetry={() => void invoices.refetch()} /> : null}
      {invoices.data?.items.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600">{messages.billing.invoicesEmpty}</p>
      ) : null}
      <ul className="mt-2 divide-y divide-slate-200">
        {invoices.data?.items.map((invoice) => (
          <li key={invoice.id} className="flex items-center justify-between py-2 text-sm">
            <span>
              {messages.billing.invoice(formatDate(invoice.issuedAt), formatMoney(invoice.amount))}
            </span>
            {invoice.url === null ? null : (
              <a
                href={invoice.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-brand-800 underline"
              >
                {messages.billing.viewInvoice}
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
