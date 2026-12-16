import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { ErrorState, LoadingState } from '../../components/states.tsx';
import { CheckoutStatus } from '../../features/billing/CheckoutStatus.tsx';
import { CurrentPlan } from '../../features/billing/CurrentPlan.tsx';
import { Invoices } from '../../features/billing/Invoices.tsx';
import { PlanOptions } from '../../features/billing/PlanOptions.tsx';
import { activationQuery } from '../../features/billing/queries.ts';
import { messages } from '../../i18n/messages.ts';
import { useApi } from '../../lib/api-context.ts';

const searchSchema = z.object({
  checkout: z.enum(['done', 'failed']).optional().catch(undefined),
});

export const Route = createFileRoute('/_app/billing')({
  validateSearch: (search) => searchSchema.parse(search),
  component: BillingPage,
});

function BillingPage() {
  const api = useApi();
  const { checkout } = Route.useSearch();
  const summary = useQuery(activationQuery(api, checkout === 'done'));
  return (
    <main className="mx-auto w-full max-w-4xl overflow-y-auto p-6">
      <h1 className="text-2xl font-bold tracking-tight text-ink">{messages.billing.title}</h1>
      <p className="mt-2 text-slate-600">{messages.billing.lead}</p>
      {checkout === undefined || summary.data === undefined ? null : (
        <CheckoutStatus status={checkout} pro={summary.data.plan === 'pro'} />
      )}
      {summary.isPending ? <LoadingState /> : null}
      {summary.isError ? <ErrorState onRetry={() => void summary.refetch()} /> : null}
      {summary.data === undefined ? null : (
        <div className="mt-6">
          <CurrentPlan summary={summary.data} />
          <PlanOptions summary={summary.data} />
          {summary.data.subscription === null ? null : <Invoices />}
        </div>
      )}
    </main>
  );
}
