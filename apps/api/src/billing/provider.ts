/**
 * The payment provider port (ADR 0021). Razorpay implements it in `razorpay.ts`; `fake.ts` stands
 * in for local development and tests. Nothing outside `src/billing/` knows which one runs.
 */
import type { Invoice, Money, SubscriptionStatus } from '@trackfill/shared';

export type Interval = 'month' | 'year';

export interface Customer {
  readonly userId: string;
  readonly name: string;
  readonly email: string;
}

export interface HostedCheckout {
  /** The provider's id for the subscription or payment link. */
  readonly ref: string;
  /** The provider's hosted payment page. */
  readonly url: string;
}

/** How an event changes the paid period of its row. */
export type PeriodChange =
  /** Paid through `end` (a subscription was charged). */
  | { readonly kind: 'paid'; readonly end: Date }
  /** A pass was paid: the service works out its end (ADR 0020). */
  | { readonly kind: 'pass-paid' }
  /** Ended at `at`: Pro stops then, or at the paid end if that comes first. */
  | { readonly kind: 'ended'; readonly at: Date }
  /** Status only; the paid period stays as it is (Pro holds until it ends). */
  | { readonly kind: 'keep' };

export interface SubscriptionChange {
  readonly ref: string;
  readonly status: SubscriptionStatus;
  readonly period: PeriodChange;
}

/** A verified webhook, normalized. `change` is absent for events we only record. */
export interface BillingEvent {
  readonly id: string;
  readonly type: string;
  /** When the provider created the event; orders events per row (ADR 0022). */
  readonly createdAt: Date;
  readonly payload: unknown;
  readonly change?: SubscriptionChange | undefined;
}

export type WebhookHeaders = Readonly<Record<string, string | string[] | undefined>>;

export interface BillingProvider {
  /** Stored in `subscriptions.provider` and `webhook_events.provider`. */
  readonly name: string;
  createSubscription(customer: Customer, interval: Interval): Promise<HostedCheckout>;
  createPassPayment(customer: Customer, price: Money): Promise<HostedCheckout>;
  /** Cancels at the end of the paid cycle; true when the provider confirmed that. */
  cancelSubscription(ref: string): Promise<{ readonly cancelAtPeriodEnd: boolean }>;
  /** Paid invoices for these subscriptions, newest first, fetched live. */
  listInvoices(refs: readonly string[]): Promise<Invoice[]>;
  /** Verifies the signature and normalizes the event; throws `WebhookSignatureError`. */
  parseWebhook(rawBody: Buffer, headers: WebhookHeaders): BillingEvent;
  /** Normalizes a stored, already verified event again, for replay (ADR 0022). */
  readEvent(eventId: string, payload: unknown): BillingEvent;
}
