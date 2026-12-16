/** Helpers for billing tests: a customer, checkout, and paying through the fake provider. */
import type { BillingOption, UserId } from '@trackfill/shared';

import type { FakeDelivery } from '../billing/fake.ts';
import type { TestHarness } from './fakes.ts';

export function addCustomer(harness: TestHarness, userId: UserId, country: 'IN' | 'US' = 'IN') {
  harness.billingStore.customers.set(userId, {
    name: 'Test User',
    email: 'test.user@example.com',
    country,
  });
}

export const refOf = (url: string) => url.split('/').at(-1) ?? '';

export async function deliver(harness: TestHarness, deliveries: readonly FakeDelivery[]) {
  const outcomes = [];
  for (const delivery of deliveries) {
    outcomes.push(await harness.webhooks.handle(delivery.rawBody, delivery.headers));
  }
  return outcomes;
}

/** Checks out and pays; returns the provider ref. */
export async function buy(harness: TestHarness, userId: UserId, option: BillingOption) {
  const { url } = await harness.billing.checkout(userId, { option });
  const ref = refOf(url);
  await deliver(harness, harness.billingProvider.pay(ref));
  return ref;
}
