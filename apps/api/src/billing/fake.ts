/**
 * The fake payment provider (ADR 0021), for local development, E2E and tests: the default driver
 * and refused in production. Its "hosted page" is `routes/fake-checkout.ts`; paying there makes
 * Razorpay-shaped events signed with a fixed test secret, which go through the same parser and
 * webhook handling as real ones.
 */
import type { Invoice, Money } from '@trackfill/shared';

import type { Clock } from '../clock.ts';
import type { IdGenerator } from '../ids.ts';
import type { BillingProvider, Customer, Interval, WebhookHeaders } from './provider.ts';
import { parseRazorpayWebhook, readRazorpayEvent, signRazorpayBody } from './razorpay-webhook.ts';

/** Not a secret: only the fake provider signs with it. */
export const FAKE_WEBHOOK_SECRET = 'trackfill-fake-webhook-secret';

interface FakeCheckout {
  readonly kind: 'subscription' | 'pass';
  readonly interval: Interval | null;
  readonly price: Money | null;
  /** End of the paid period, once paid. */
  paidUntil: Date | null;
  readonly invoices: Invoice[];
}

/** A webhook delivery: what Razorpay would POST. */
export interface FakeDelivery {
  readonly rawBody: Buffer;
  readonly headers: WebhookHeaders;
}

export interface FakeBillingProvider extends BillingProvider {
  /** Whether this provider created the ref (the hosted page 404s otherwise). */
  has(ref: string): boolean;
  /** The events a successful payment sends. */
  pay(ref: string): FakeDelivery[];
  /** The event a declined payment sends. */
  fail(ref: string): FakeDelivery[];
  /** The event Razorpay sends when a subscription ends (used to test a downgrade). */
  end(ref: string): FakeDelivery[];
}

export interface FakeProviderOptions {
  /** The web origin; the hosted page is served through it (`/api` is proxied). */
  readonly webOrigin: string;
  readonly clock: Clock;
  readonly generateId: IdGenerator;
}

function addInterval(from: Date, interval: Interval): Date {
  const end = new Date(from);
  if (interval === 'month') end.setUTCMonth(end.getUTCMonth() + 1);
  else end.setUTCFullYear(end.getUTCFullYear() + 1);
  return end;
}

const unix = (date: Date) => Math.floor(date.getTime() / 1000);

/** Razorpay-shaped deliveries signed with the fake secret. */
function createFakeEvents(options: FakeProviderOptions) {
  function deliver(event: string, payload: object): FakeDelivery {
    const now = options.clock.now();
    const rawBody = Buffer.from(JSON.stringify({ event, created_at: unix(now), payload }));
    return {
      rawBody,
      headers: {
        'x-razorpay-signature': signRazorpayBody(rawBody, FAKE_WEBHOOK_SECRET),
        'x-razorpay-event-id': `evt_fake_${options.generateId().replaceAll('-', '')}`,
      },
    };
  }
  const subscription = (ref: string, status: string, extra: object = {}) => ({
    subscription: { entity: { id: ref, status, ...extra } },
  });

  return {
    /** A first payment: authenticated, activated and charged, paid for one interval. */
    paySubscription(ref: string, checkout: FakeCheckout): FakeDelivery[] {
      const now = options.clock.now();
      const end = addInterval(checkout.paidUntil ?? now, checkout.interval ?? 'month');
      checkout.paidUntil = end;
      checkout.invoices.push({
        id: `inv_fake${String(checkout.invoices.length + 1)}`,
        amount: checkout.price ?? { amountMinor: '0', currency: 'INR' },
        issuedAt: now.toISOString(),
        url: null,
      });
      const entity = { current_start: unix(now), current_end: unix(end) };
      return [
        deliver('subscription.authenticated', subscription(ref, 'authenticated')),
        deliver('subscription.activated', subscription(ref, 'active', entity)),
        deliver('subscription.charged', subscription(ref, 'active', entity)),
      ];
    },
    payPass: (ref: string) => [
      deliver('payment_link.paid', { payment_link: { entity: { id: ref, status: 'paid' } } }),
    ],
    fail: (ref: string) => [
      deliver('payment.failed', { payment: { entity: { id: `pay_fail_${ref}` } } }),
    ],
    end: (ref: string) => [
      deliver(
        'subscription.completed',
        subscription(ref, 'completed', { ended_at: unix(options.clock.now()) }),
      ),
    ],
  };
}

export function createFakeBillingProvider(options: FakeProviderOptions): FakeBillingProvider {
  const checkouts = new Map<string, FakeCheckout>();
  const events = createFakeEvents(options);

  function require(ref: string): FakeCheckout {
    const checkout = checkouts.get(ref);
    if (checkout === undefined) throw new Error(`Unknown fake checkout ${ref}`);
    return checkout;
  }

  function create(prefix: string, checkout: FakeCheckout) {
    const ref = `${prefix}_fake${options.generateId().replaceAll('-', '').slice(-14)}`;
    checkouts.set(ref, checkout);
    return { ref, url: `${options.webOrigin}/api/v1/test/billing/checkout/${ref}` };
  }

  return {
    name: 'fake',

    createSubscription(_customer: Customer, interval: Interval) {
      const price: Money = {
        amountMinor: interval === 'month' ? '24900' : '149900',
        currency: 'INR',
      };
      return Promise.resolve(
        create('sub', { kind: 'subscription', interval, price, paidUntil: null, invoices: [] }),
      );
    },

    createPassPayment(_customer: Customer, price: Money) {
      return Promise.resolve(
        create('plink', { kind: 'pass', interval: null, price, paidUntil: null, invoices: [] }),
      );
    },

    cancelSubscription(ref: string) {
      require(ref);
      return Promise.resolve({ cancelAtPeriodEnd: true });
    },

    listInvoices(refs: readonly string[]) {
      return Promise.resolve(
        refs
          .flatMap((ref) => checkouts.get(ref)?.invoices ?? [])
          .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)),
      );
    },

    parseWebhook: (rawBody, headers) => parseRazorpayWebhook(rawBody, headers, FAKE_WEBHOOK_SECRET),
    readEvent: readRazorpayEvent,

    has: (ref) => checkouts.has(ref),

    pay(ref) {
      const checkout = require(ref);
      return checkout.kind === 'subscription'
        ? events.paySubscription(ref, checkout)
        : events.payPass(ref);
    },

    fail(ref) {
      require(ref);
      return events.fail(ref);
    },

    end(ref) {
      require(ref);
      return events.end(ref);
    },
  };
}
