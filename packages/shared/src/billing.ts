/** Billing contracts between the API and the web app (ADRs 0020–0022). */
import { z } from 'zod';

import { BILLING_OPTIONS, ENTITLEMENTS } from './plans.ts';
import { moneySchema } from './profile.ts';
import { COUNTRIES } from './users.ts';

export const SUBSCRIPTION_KINDS = ['subscription', 'pass'] as const;
export const SUBSCRIPTION_INTERVALS = ['month', 'year'] as const;
/** Provider statuses as stored; only `current_period_end` decides Pro (ADR 0020). */
export const SUBSCRIPTION_STATUSES = [
  'created',
  'authenticated',
  'active',
  'pending',
  'halted',
  'cancelled',
  'completed',
  'expired',
  'paid',
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/** POST /api/v1/billing/checkout */
export const checkoutInputSchema = z.object({ option: z.enum(BILLING_OPTIONS) });
export type CheckoutInput = z.infer<typeof checkoutInputSchema>;

/** Where to send the browser: the provider's hosted payment page. */
export const checkoutResultSchema = z.object({ url: z.url() });

export const billingSummarySchema = z.object({
  plan: z.enum(ENTITLEMENTS),
  country: z.enum(COUNTRIES),
  /** What pays for Pro now (or most recently), if anything. */
  subscription: z
    .object({
      kind: z.enum(SUBSCRIPTION_KINDS),
      interval: z.enum(SUBSCRIPTION_INTERVALS).nullable(),
      status: z.enum(SUBSCRIPTION_STATUSES),
      currentPeriodEnd: z.iso.datetime().nullable(),
      cancelAtPeriodEnd: z.boolean(),
    })
    .nullable(),
  /** Free users' active jobs and the limit; null for Pro. */
  activeJobs: z.object({ count: z.int(), limit: z.int() }).nullable(),
});
export type BillingSummary = z.infer<typeof billingSummarySchema>;

export const invoiceSchema = z.object({
  id: z.string(),
  amount: moneySchema,
  issuedAt: z.iso.datetime(),
  url: z.url().nullable(),
});
export const invoiceListSchema = z.object({ items: z.array(invoiceSchema) });
export type Invoice = z.infer<typeof invoiceSchema>;
