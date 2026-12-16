import { describe, expect, it } from 'vitest';

import { ConflictError, ForbiddenError, UnauthenticatedError } from '../errors.ts';
import { addCustomer, buy, refOf } from '../testing/billing-helpers.ts';
import { createHarness, userId } from '../testing/fakes.ts';

const alice = userId(1);
const DAY = 86_400_000;

function setup(country: 'IN' | 'US' = 'IN') {
  const harness = createHarness();
  addCustomer(harness, alice, country);
  return harness;
}

describe('billing summary', () => {
  it('shows a free user their active jobs against the limit', async () => {
    const harness = setup();
    await harness.jobs.create(alice, {
      title: 'A',
      company: 'Acme',
      source: 'manual',
      stage: 'saved',
    });
    expect(await harness.billing.summary(alice)).toEqual({
      plan: 'free',
      country: 'IN',
      subscription: null,
      activeJobs: { count: 1, limit: 30 },
    });
  });

  it('needs a signed-in user that exists', async () => {
    const harness = createHarness();
    await expect(harness.billing.summary(alice)).rejects.toThrow(UnauthenticatedError);
  });
});

describe('checkout', () => {
  it("returns the provider's hosted page and grants nothing until paid", async () => {
    const harness = setup();
    const { url } = await harness.billing.checkout(alice, { option: 'monthly' });
    expect(url).toMatch(/^http:\/\/localhost:5173\/api\/v1\/test\/billing\/checkout\/sub_fake/u);
    const [row] = [...harness.billingStore.subscriptions.values()];
    expect(row).toMatchObject({
      kind: 'subscription',
      interval: 'month',
      status: 'created',
      currentPeriodEnd: null,
    });
    expect((await harness.billing.summary(alice)).plan).toBe('free');
  });

  it('returns the same checkout for a retried Idempotency-Key', async () => {
    const harness = setup();
    const first = await harness.billing.checkout(alice, { option: 'yearly' }, 'key-12345678');
    const again = await harness.billing.checkout(alice, { option: 'yearly' }, 'key-12345678');
    expect(again).toEqual(first);
    expect(harness.billingStore.subscriptions.size).toBe(1);
  });

  it('is refused in the US until checkout is available there', async () => {
    const harness = setup('US');
    await expect(harness.billing.checkout(alice, { option: 'monthly' })).rejects.toThrow(
      ForbiddenError,
    );
    expect(harness.billingStore.subscriptions.size).toBe(0);
  });

  it('refuses a subscription to a Pro user and a pass during a subscription', async () => {
    const harness = setup();
    await buy(harness, alice, 'monthly');
    await expect(harness.billing.checkout(alice, { option: 'yearly' })).rejects.toThrow(
      ConflictError,
    );
    await expect(harness.billing.checkout(alice, { option: 'pass' })).rejects.toThrow(
      ConflictError,
    );
  });

  it('sells another pass during a pass, but no subscription', async () => {
    const harness = setup();
    await buy(harness, alice, 'pass');
    await expect(harness.billing.checkout(alice, { option: 'monthly' })).rejects.toThrow(
      ConflictError,
    );
    const { url } = await harness.billing.checkout(alice, { option: 'pass' });
    expect(refOf(url)).toMatch(/^plink_fake/u);
  });

  it('releases the Idempotency-Key when checkout fails', async () => {
    const harness = setup('US');
    await expect(
      harness.billing.checkout(alice, { option: 'monthly' }, 'key-abcdefgh'),
    ).rejects.toThrow();
    expect(harness.idempotency.entries.has(`checkout:${alice}:key-abcdefgh`)).toBe(false);
  });
});

describe('cancel and invoices', () => {
  it('stops renewal but keeps Pro until the paid period ends', async () => {
    const harness = setup();
    await buy(harness, alice, 'monthly');
    const summary = await harness.billing.cancel(alice);
    expect(summary).toMatchObject({
      plan: 'pro',
      subscription: { kind: 'subscription', status: 'active', cancelAtPeriodEnd: true },
      activeJobs: null,
    });
    await expect(harness.billing.cancel(alice)).rejects.toThrow(ConflictError);
    harness.clock.advance(32 * DAY);
    expect((await harness.billing.summary(alice)).plan).toBe('free');
  });

  it('has nothing to cancel without a subscription', async () => {
    const harness = setup();
    await expect(harness.billing.cancel(alice)).rejects.toThrow(ConflictError);
  });

  it('lists invoices of paid subscriptions', async () => {
    const harness = setup();
    expect(await harness.billing.invoices(alice)).toEqual({ items: [] });
    await buy(harness, alice, 'monthly');
    const { items } = await harness.billing.invoices(alice);
    expect(items).toHaveLength(1);
    expect(items[0]?.amount).toEqual({ amountMinor: '24900', currency: 'INR' });
  });
});
