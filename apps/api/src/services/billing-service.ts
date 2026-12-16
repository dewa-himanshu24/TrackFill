/**
 * The signed-in user's billing (ADRs 0020, 0021): what they have, checkout through the provider's
 * hosted page, cancelling renewal, and invoices. Nothing here grants Pro; only verified webhooks
 * do (`billing-webhooks.ts`).
 */
import {
  type BillingOption,
  type BillingSummary,
  type CheckoutInput,
  checkoutInputSchema,
  type Invoice,
  PLAN_LIMITS,
  priceFor,
  type UserId,
} from '@trackfill/shared';

import type { BillingProvider, Customer, HostedCheckout, Interval } from '../billing/provider.ts';
import type { Clock } from '../clock.ts';
import { ConflictError, ForbiddenError, UnauthenticatedError } from '../errors.ts';
import type { IdempotencyStore } from '../idempotency.ts';
import type { IdGenerator } from '../ids.ts';
import type {
  BillingCustomer,
  BillingRepository,
  BillingUnitOfWork,
} from '../repositories/billing-repository.ts';

interface BillingServiceDependencies {
  readonly unitOfWork: BillingUnitOfWork;
  readonly provider: BillingProvider;
  readonly idempotency: IdempotencyStore;
  readonly clock: Clock;
  readonly generateId: IdGenerator;
}

type Deps = BillingServiceDependencies;

const INTERVALS: Readonly<Record<Exclude<BillingOption, 'pass'>, Interval>> = {
  monthly: 'month',
  yearly: 'year',
};

async function requireCustomer(repository: BillingRepository, userId: UserId) {
  const customer = await repository.customer(userId);
  if (customer === undefined) throw new UnauthenticatedError('Sign in to continue');
  return customer;
}

async function summaryOf(
  repository: BillingRepository,
  userId: UserId,
  now: Date,
): Promise<BillingSummary> {
  const customer = await requireCustomer(repository, userId);
  const access = await repository.access(userId, now);
  const row = await repository.current(userId);
  return {
    plan: access.pro ? 'pro' : 'free',
    country: customer.country,
    subscription:
      row === undefined
        ? null
        : {
            kind: row.kind,
            interval: row.interval,
            status: row.status,
            currentPeriodEnd: row.currentPeriodEnd?.toISOString() ?? null,
            cancelAtPeriodEnd: row.cancelAtPeriodEnd,
          },
    activeJobs: access.pro
      ? null
      : { count: access.activeCount, limit: PLAN_LIMITS.free.activeJobs ?? 0 },
  };
}

/** Passes can't be stacked on a subscription, and a subscription isn't sold to a Pro user. */
async function assertCanBuy(
  repository: BillingRepository,
  userId: UserId,
  option: BillingOption,
  now: Date,
) {
  if (option === 'pass') {
    if ((await repository.runningSubscription(userId, now)) !== undefined) {
      throw new ConflictError(
        'You have a renewing subscription; a pass can be bought after it ends',
      );
    }
    return;
  }
  if (await repository.hasPro(userId, now)) throw new ConflictError('You already have Pro');
}

function startCheckout(
  provider: BillingProvider,
  customer: Customer,
  country: BillingCustomer['country'],
  option: BillingOption,
): Promise<HostedCheckout> {
  const price = priceFor(country, option);
  if (price?.available !== true) {
    throw new ForbiddenError("Checkout isn't available in your country yet");
  }
  return option === 'pass'
    ? provider.createPassPayment(customer, price.price)
    : provider.createSubscription(customer, INTERVALS[option]);
}

async function createCheckout(deps: Deps, userId: UserId, option: BillingOption): Promise<string> {
  return deps.unitOfWork(async (repository) => {
    await repository.lockUser(userId);
    const now = deps.clock.now();
    const customer = await requireCustomer(repository, userId);
    await assertCanBuy(repository, userId, option, now);
    const checkout = await startCheckout(
      deps.provider,
      { userId, name: customer.name, email: customer.email },
      customer.country,
      option,
    );
    // The row maps the provider's webhooks to this user; it grants nothing until paid.
    await repository.insertSubscription({
      id: deps.generateId(),
      userId,
      provider: deps.provider.name,
      providerRef: checkout.ref,
      kind: option === 'pass' ? 'pass' : 'subscription',
      interval: option === 'pass' ? null : INTERVALS[option],
      status: 'created',
      createdAt: now,
      updatedAt: now,
    });
    return checkout.url;
  });
}

/** With an Idempotency-Key, a retried request returns the first checkout's URL. */
async function checkout(
  deps: Deps,
  userId: UserId,
  input: CheckoutInput,
  idempotencyKey?: string,
): Promise<{ url: string }> {
  const { option } = checkoutInputSchema.parse(input);
  if (idempotencyKey === undefined) return { url: await createCheckout(deps, userId, option) };
  const key = `checkout:${userId}:${idempotencyKey}`;
  const reservation = await deps.idempotency.reserve(key);
  if (reservation.status === 'pending') {
    throw new ConflictError('A request with this Idempotency-Key is still in progress');
  }
  if (reservation.status === 'done') return { url: reservation.value };
  try {
    const url = await createCheckout(deps, userId, option);
    await deps.idempotency.complete(key, url);
    return { url };
  } catch (error) {
    await deps.idempotency.release(key);
    throw error;
  }
}

/** Stops renewal; Pro lasts until the paid period ends. */
async function cancel(deps: Deps, userId: UserId): Promise<BillingSummary> {
  return deps.unitOfWork(async (repository) => {
    const now = deps.clock.now();
    const running = await repository.runningSubscription(userId, now);
    if (running === undefined || running.cancelAtPeriodEnd) {
      throw new ConflictError('There is no renewing subscription to cancel');
    }
    const result = await deps.provider.cancelSubscription(running.providerRef);
    await repository.updateSubscription(running.id, {
      cancelAtPeriodEnd: result.cancelAtPeriodEnd,
      updatedAt: now,
    });
    return summaryOf(repository, userId, now);
  });
}

async function invoices(deps: Deps, userId: UserId): Promise<{ items: Invoice[] }> {
  const refs = await deps.unitOfWork((repository) => repository.paidSubscriptionRefs(userId));
  return { items: refs.length === 0 ? [] : await deps.provider.listInvoices(refs) };
}

export function createBillingService(deps: Deps) {
  return {
    summary: (userId: UserId) =>
      deps.unitOfWork((repository) => summaryOf(repository, userId, deps.clock.now())),
    checkout: (userId: UserId, input: CheckoutInput, idempotencyKey?: string) =>
      checkout(deps, userId, input, idempotencyKey),
    cancel: (userId: UserId) => cancel(deps, userId),
    invoices: (userId: UserId) => invoices(deps, userId),
  };
}

export type BillingService = ReturnType<typeof createBillingService>;
