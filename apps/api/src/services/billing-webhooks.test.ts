import { describe, expect, it } from 'vitest';

import { signRazorpayBody } from '../billing/razorpay-webhook.ts';
import { FAKE_WEBHOOK_SECRET } from '../billing/fake.ts';
import { NotFoundError, WebhookSignatureError } from '../errors.ts';
import { addCustomer, buy, deliver, refOf } from '../testing/billing-helpers.ts';
import { createHarness, userId } from '../testing/fakes.ts';

const alice = userId(1);
const DAY = 86_400_000;

function setup() {
  const harness = createHarness();
  addCustomer(harness, alice);
  return harness;
}

/** A Razorpay-shaped event signed with the fake provider's secret. */
function signed(body: object, eventId: string) {
  const rawBody = Buffer.from(JSON.stringify(body));
  return {
    rawBody,
    headers: {
      'x-razorpay-signature': signRazorpayBody(rawBody, FAKE_WEBHOOK_SECRET),
      'x-razorpay-event-id': eventId,
    },
  };
}

const unix = (date: Date) => Math.floor(date.getTime() / 1000);

describe('payment webhooks', () => {
  it('grants Pro once a subscription is charged', async () => {
    const harness = setup();
    const { url } = await harness.billing.checkout(alice, { option: 'monthly' });
    const outcomes = await deliver(harness, harness.billingProvider.pay(refOf(url)));
    expect(outcomes).toEqual(['applied', 'applied', 'applied']);
    const summary = await harness.billing.summary(alice);
    expect(summary.plan).toBe('pro');
    expect(summary.subscription).toMatchObject({
      status: 'active',
      currentPeriodEnd: '2027-01-14T10:00:00.000Z',
    });
    expect(
      [...harness.billingStore.events.values()].every((event) => event.processedAt !== null),
    ).toBe(true);
  });

  it('grants nothing on authentication alone, or on a failed payment', async () => {
    const harness = setup();
    const { url } = await harness.billing.checkout(alice, { option: 'monthly' });
    const ref = refOf(url);
    const [authenticated] = harness.billingProvider.pay(ref);
    await deliver(harness, authenticated === undefined ? [] : [authenticated]);
    expect((await harness.billing.summary(alice)).plan).toBe('free');
    expect(await deliver(harness, harness.billingProvider.fail(ref))).toEqual(['ignored']);
    expect((await harness.billing.summary(alice)).plan).toBe('free');
  });

  it('applies a duplicate delivery once', async () => {
    const harness = setup();
    const { url } = await harness.billing.checkout(alice, { option: 'pass' });
    const [paid] = harness.billingProvider.pay(refOf(url));
    if (paid === undefined) throw new Error('no event');
    expect(await deliver(harness, [paid, paid])).toEqual(['applied', 'duplicate']);
    const [row] = [...harness.billingStore.subscriptions.values()];
    expect(row?.currentPeriodEnd).toEqual(new Date('2027-03-14T10:00:00.000Z'));
  });

  it('rejects a bad signature and stores nothing', async () => {
    const harness = setup();
    const { url } = await harness.billing.checkout(alice, { option: 'pass' });
    const [paid] = harness.billingProvider.pay(refOf(url));
    if (paid === undefined) throw new Error('no event');
    const forged = { ...paid.headers, 'x-razorpay-signature': 'ab'.repeat(32) };
    await expect(harness.webhooks.handle(paid.rawBody, forged)).rejects.toThrow(
      WebhookSignatureError,
    );
    expect(harness.billingStore.events.size).toBe(0);
    expect((await harness.billing.summary(alice)).plan).toBe('free');
  });

  it('ignores an event older than the last one applied', async () => {
    const harness = setup();
    const ref = await buy(harness, alice, 'monthly');
    const charged = new Date(harness.clock.now().getTime());
    harness.clock.advance(DAY);
    // A late "halted" from before the charge arrives after it: recorded, not applied.
    const halted = signed(
      {
        event: 'subscription.halted',
        created_at: unix(charged) - 60,
        payload: { subscription: { entity: { id: ref, status: 'halted' } } },
      },
      'evt_late',
    );
    expect(await harness.webhooks.handle(halted.rawBody, halted.headers)).toBe('stale');
    expect((await harness.billing.summary(alice)).subscription?.status).toBe('active');
    expect(harness.billingStore.events.has('fake:evt_late')).toBe(true);
  });

  it('keeps Pro through payment trouble until the paid period ends', async () => {
    const harness = setup();
    const ref = await buy(harness, alice, 'monthly');
    harness.clock.advance(DAY);
    const halted = signed(
      {
        event: 'subscription.halted',
        created_at: unix(harness.clock.now()),
        payload: { subscription: { entity: { id: ref, status: 'halted' } } },
      },
      'evt_halted',
    );
    expect(await harness.webhooks.handle(halted.rawBody, halted.headers)).toBe('applied');
    expect(await harness.billing.summary(alice)).toMatchObject({
      plan: 'pro',
      subscription: { status: 'halted' },
    });
    harness.clock.advance(31 * DAY);
    expect((await harness.billing.summary(alice)).plan).toBe('free');
  });

  it('ends Pro when the subscription ends', async () => {
    const harness = setup();
    const ref = await buy(harness, alice, 'monthly');
    harness.clock.advance(1000);
    await deliver(harness, harness.billingProvider.end(ref));
    expect(await harness.billing.summary(alice)).toMatchObject({
      plan: 'free',
      subscription: { status: 'completed' },
    });
  });

  it('starts a second pass when the running one ends', async () => {
    const harness = setup();
    await buy(harness, alice, 'pass');
    harness.clock.advance(10 * DAY);
    await buy(harness, alice, 'pass');
    const ends = [...harness.billingStore.subscriptions.values()].map((row) =>
      row.currentPeriodEnd?.toISOString(),
    );
    expect(ends).toEqual(['2027-03-14T10:00:00.000Z', '2027-06-14T10:00:00.000Z']);
  });

  it('records events for unknown subscriptions and other types', async () => {
    const harness = setup();
    const unknown = signed(
      {
        event: 'subscription.charged',
        created_at: unix(harness.clock.now()),
        payload: {
          subscription: {
            entity: {
              id: 'sub_nobody',
              status: 'active',
              current_end: unix(harness.clock.now()) + 100,
            },
          },
        },
      },
      'evt_unknown',
    );
    expect(await harness.webhooks.handle(unknown.rawBody, unknown.headers)).toBe('unknown-ref');
    expect(harness.billingStore.events.size).toBe(1);
  });

  it('replays a stored event without applying a pass twice', async () => {
    const harness = setup();
    await buy(harness, alice, 'pass');
    const [stored] = [...harness.billingStore.events.values()];
    const before = [...harness.billingStore.subscriptions.values()][0]?.currentPeriodEnd;
    expect(await harness.webhooks.replay(stored?.eventId ?? '')).toBe('applied');
    expect([...harness.billingStore.subscriptions.values()][0]?.currentPeriodEnd).toEqual(before);
    await expect(harness.webhooks.replay('evt_missing')).rejects.toThrow(NotFoundError);
  });
});
