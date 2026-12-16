/**
 * Razorpay over its REST API with `fetch`, no SDK (ADR 0021). Subscriptions use the hosted
 * `short_url`; the three-month pass is a Payment Link. Test keys only outside production
 * (`src/env.ts` refuses `rzp_live_` keys there).
 */
import type { Invoice, Money } from '@trackfill/shared';
import { z } from 'zod';

import type { BillingProvider, Customer, HostedCheckout, Interval } from './provider.ts';
import { parseRazorpayWebhook, readRazorpayEvent } from './razorpay-webhook.ts';

const API = 'https://api.razorpay.com/v1';
const TIMEOUT_MS = 10_000;
/** Razorpay needs a cycle count; about ten years of renewals. */
const TOTAL_COUNT: Readonly<Record<Interval, number>> = { month: 120, year: 10 };

export interface RazorpayConfig {
  readonly keyId: string;
  readonly keySecret: string;
  readonly webhookSecret: string;
  readonly plans: Readonly<Record<Interval, string>>;
  /** Where the pass's hosted page sends the browser after paying. */
  readonly returnUrl: string;
  readonly fetch?: typeof fetch;
}

export class RazorpayError extends Error {
  override name = 'RazorpayError';
}

const hosted = z.object({ id: z.string().min(1), short_url: z.url() });
const cancelled = z.object({ status: z.string() });
const invoices = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      amount: z.number().int().nonnegative(),
      currency: z.enum(['INR', 'USD']),
      status: z.string(),
      date: z.number().int().nullable().optional(),
      issued_at: z.number().int().nullable().optional(),
      short_url: z.string().nullable().optional(),
    }),
  ),
});

function toInvoice(item: z.infer<typeof invoices>['items'][number]): Invoice {
  const issued = item.issued_at ?? item.date ?? 0;
  return {
    id: item.id,
    amount: { amountMinor: String(item.amount), currency: item.currency },
    issuedAt: new Date(issued * 1000).toISOString(),
    url: item.short_url?.startsWith('https://') === true ? item.short_url : null,
  };
}

/** One authenticated JSON call to Razorpay's API, validated with `schema`. */
function createClient(config: RazorpayConfig) {
  const send = config.fetch ?? fetch;
  const authorization = `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64')}`;
  return async function call<T>(schema: z.ZodType<T>, path: string, body?: object): Promise<T> {
    const response = await send(`${API}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // Never include the response body: it can echo customer details.
    if (!response.ok) {
      throw new RazorpayError(`Razorpay ${path} answered ${String(response.status)}`);
    }
    const parsed = schema.safeParse(await response.json());
    if (!parsed.success) throw new RazorpayError(`Unexpected Razorpay response from ${path}`);
    return parsed.data;
  };
}

export function createRazorpayProvider(config: RazorpayConfig): BillingProvider {
  const call = createClient(config);
  const toCheckout = (entity: z.infer<typeof hosted>): HostedCheckout => ({
    ref: entity.id,
    url: entity.short_url,
  });

  return {
    name: 'razorpay',

    async createSubscription(customer: Customer, interval: Interval) {
      const entity = await call(hosted, '/subscriptions', {
        plan_id: config.plans[interval],
        total_count: TOTAL_COUNT[interval],
        customer_notify: 1,
        notes: { user_id: customer.userId },
      });
      return toCheckout(entity);
    },

    async createPassPayment(customer: Customer, price: Money) {
      const entity = await call(hosted, '/payment_links', {
        amount: Number(price.amountMinor),
        currency: price.currency,
        description: 'TrackFill Pro, 3 months',
        customer: { name: customer.name, email: customer.email },
        notify: { email: false, sms: false },
        callback_url: config.returnUrl,
        callback_method: 'get',
        notes: { user_id: customer.userId },
      });
      return toCheckout(entity);
    },

    async cancelSubscription(ref: string) {
      const entity = await call(cancelled, `/subscriptions/${encodeURIComponent(ref)}/cancel`, {
        cancel_at_cycle_end: 1,
      });
      return { cancelAtPeriodEnd: entity.status !== 'cancelled' };
    },

    async listInvoices(refs: readonly string[]) {
      const pages = await Promise.all(
        refs.map((ref) =>
          call(invoices, `/invoices?subscription_id=${encodeURIComponent(ref)}&count=100`),
        ),
      );
      return pages
        .flatMap((page) => page.items)
        .filter((item) => item.status === 'paid')
        .map(toInvoice)
        .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
    },

    parseWebhook: (rawBody, headers) =>
      parseRazorpayWebhook(rawBody, headers, config.webhookSecret),
    readEvent: readRazorpayEvent,
  };
}
