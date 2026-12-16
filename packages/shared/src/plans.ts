/**
 * Plans, limits and prices: the single source of truth (PROMPT.md §3.9, ADR 0020). The API
 * enforces these limits; the web app shows them. Nothing else may hard-code a limit or a price.
 */
import type { Money } from './profile.ts';
import type { COUNTRIES } from './users.ts';

export const ENTITLEMENTS = ['free', 'pro'] as const;
export type Entitlement = (typeof ENTITLEMENTS)[number];

export interface PlanLimits {
  /** Jobs not archived; null means unlimited. */
  readonly activeJobs: number | null;
  /** AI cover letters and answers per calendar month (enforced from M6). */
  readonly aiDraftsPerMonth: number;
  /** Match scores per calendar month; null means unlimited (enforced from M6). */
  readonly matchScoresPerMonth: number | null;
  /** The stats page (M7). */
  readonly stats: boolean;
  /** The saved answers library (M6). */
  readonly savedAnswers: boolean;
}

export const PLAN_LIMITS: Readonly<Record<Entitlement, PlanLimits>> = {
  free: {
    activeJobs: 30,
    aiDraftsPerMonth: 5,
    matchScoresPerMonth: 3,
    stats: false,
    savedAnswers: false,
  },
  pro: {
    activeJobs: null,
    aiDraftsPerMonth: 200,
    matchScoresPerMonth: null,
    stats: true,
    savedAnswers: true,
  },
};

/** How Pro can be bought: subscriptions renew; the pass is paid once. */
export const BILLING_OPTIONS = ['monthly', 'yearly', 'pass'] as const;
export type BillingOption = (typeof BILLING_OPTIONS)[number];

/** How long one pass lasts. */
export const PASS_MONTHS = 3;

export interface PriceOption {
  readonly option: BillingOption;
  readonly price: Money;
  /** False where checkout isn't offered yet (the US until a merchant of record, ADR 0021). */
  readonly available: boolean;
}

const inr = (amountMinor: string): Money => ({ amountMinor, currency: 'INR' });

export const PRICES: Readonly<Record<(typeof COUNTRIES)[number], readonly PriceOption[]>> = {
  IN: [
    { option: 'monthly', price: inr('24900'), available: true },
    { option: 'pass', price: inr('59900'), available: true },
    { option: 'yearly', price: inr('149900'), available: true },
  ],
  // Placeholder until US pricing via a merchant of record ("Later" in PROMPT.md §8).
  US: [{ option: 'monthly', price: { amountMinor: '900', currency: 'USD' }, available: false }],
};

export function priceFor(
  country: (typeof COUNTRIES)[number],
  option: BillingOption,
): PriceOption | undefined {
  return PRICES[country].find((entry) => entry.option === option);
}

/** True when a user with `activeJobs` active jobs may add one more. */
export function canAddActiveJob(entitlement: Entitlement, activeJobs: number): boolean {
  const limit = PLAN_LIMITS[entitlement].activeJobs;
  return limit === null || activeJobs < limit;
}
