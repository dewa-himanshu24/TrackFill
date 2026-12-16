import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import type { BillingOption, BillingSummary } from '@trackfill/shared';

import { useApi } from '../../lib/api-context.ts';
import type { Api } from '../../lib/api.ts';

export const billingKeys = {
  // Under 'jobs' so that saving, archiving or deleting a job refreshes the free-plan usage.
  summary: ['jobs', 'billing'] as const,
  invoices: ['billing-invoices'] as const,
};

export const billingQuery = (api: Api) =>
  queryOptions({ queryKey: billingKeys.summary, queryFn: ({ signal }) => api.billing(signal) });

export const invoicesQuery = (api: Api) =>
  queryOptions({ queryKey: billingKeys.invoices, queryFn: ({ signal }) => api.invoices(signal) });

/** While a payment is confirmed by webhook, poll until Pro shows up (ADR 0021). */
export const activationQuery = (api: Api, waiting: boolean) =>
  queryOptions({
    ...billingQuery(api),
    refetchInterval: (query) => (waiting && query.state.data?.plan !== 'pro' ? 2000 : false),
  });

/** Starts checkout and sends the browser to the provider's hosted page. */
/** Leaving the app for the provider's page; an object so tests can watch it. */
export const checkoutNavigation = {
  leave(url: string): void {
    window.location.assign(url);
  },
};

export function useCheckout() {
  const api = useApi();
  return useMutation({
    mutationFn: (option: BillingOption) => api.checkout(option, crypto.randomUUID()),
    onSuccess: ({ url }) => {
      checkoutNavigation.leave(url);
    },
  });
}

/** Stops renewal; shown at once and rolled back if the API refuses. */
export function useCancelRenewal() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.cancelRenewal(),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: billingKeys.summary });
      const before = queryClient.getQueryData<BillingSummary>(billingKeys.summary);
      const subscription = before?.subscription ?? null;
      if (before !== undefined && subscription !== null) {
        queryClient.setQueryData<BillingSummary>(billingKeys.summary, {
          ...before,
          subscription: { ...subscription, cancelAtPeriodEnd: true },
        });
      }
      return { before };
    },
    onError: (_error, _variables, context) => {
      queryClient.setQueryData(billingKeys.summary, context?.before);
    },
    onSuccess: (summary) => {
      queryClient.setQueryData(billingKeys.summary, summary);
    },
  });
}

/** After Pro arrives, every job's read-only flag and the user's plan change. */
export async function refreshAfterUpgrade(queryClient: ReturnType<typeof useQueryClient>) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['me'] }),
    queryClient.invalidateQueries({ queryKey: ['jobs'] }),
  ]);
}
