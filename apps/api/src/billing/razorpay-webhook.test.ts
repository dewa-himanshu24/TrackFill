import { describe, expect, it } from 'vitest';

import { WebhookSignatureError } from '../errors.ts';
import { parseRazorpayWebhook, signRazorpayBody } from './razorpay-webhook.ts';

const SECRET = 'test-webhook-secret';
const AT = 1_765_000_000;

function delivery(body: object, secret = SECRET, eventId = 'evt_1') {
  const rawBody = Buffer.from(JSON.stringify(body));
  return {
    rawBody,
    headers: {
      'x-razorpay-signature': signRazorpayBody(rawBody, secret),
      'x-razorpay-event-id': eventId,
    },
  };
}

const subscriptionEvent = (event: string, entity: object) => ({
  event,
  created_at: AT,
  payload: { subscription: { entity: { id: 'sub_1', ...entity } } },
});

const parse = (body: object) => {
  const { rawBody, headers } = delivery(body);
  return parseRazorpayWebhook(rawBody, headers, SECRET);
};

describe('Razorpay webhooks', () => {
  it('rejects a wrong or missing signature and a missing event id', () => {
    const { rawBody, headers } = delivery(subscriptionEvent('subscription.charged', {}), 'other');
    expect(() => parseRazorpayWebhook(rawBody, headers, SECRET)).toThrow(WebhookSignatureError);
    expect(() => parseRazorpayWebhook(rawBody, { 'x-razorpay-event-id': 'evt_1' }, SECRET)).toThrow(
      WebhookSignatureError,
    );
    const signed = delivery(subscriptionEvent('subscription.charged', {}));
    expect(() =>
      parseRazorpayWebhook(
        signed.rawBody,
        { 'x-razorpay-signature': signed.headers['x-razorpay-signature'] },
        SECRET,
      ),
    ).toThrow(WebhookSignatureError);
  });

  it('rejects a body changed after signing', () => {
    const { rawBody, headers } = delivery(subscriptionEvent('subscription.charged', {}));
    const tampered = Buffer.from(rawBody.toString().replace('sub_1', 'sub_2'));
    expect(() => parseRazorpayWebhook(tampered, headers, SECRET)).toThrow(WebhookSignatureError);
  });

  it('turns a charge into a paid period', () => {
    const event = parse(
      subscriptionEvent('subscription.charged', { status: 'active', current_end: AT + 86_400 }),
    );
    expect(event).toMatchObject({ id: 'evt_1', type: 'subscription.charged' });
    expect(event.createdAt).toEqual(new Date(AT * 1000));
    expect(event.change).toEqual({
      ref: 'sub_1',
      status: 'active',
      period: { kind: 'paid', end: new Date((AT + 86_400) * 1000) },
    });
  });

  it('keeps the paid period on payment trouble and ends it on cancel or completion', () => {
    expect(
      parse(subscriptionEvent('subscription.halted', { status: 'halted' })).change?.period,
    ).toEqual({
      kind: 'keep',
    });
    expect(
      parse(subscriptionEvent('subscription.authenticated', { status: 'authenticated' })).change
        ?.period,
    ).toEqual({ kind: 'keep' });
    expect(
      parse(subscriptionEvent('subscription.cancelled', { status: 'cancelled', ended_at: AT + 5 }))
        .change?.period,
    ).toEqual({ kind: 'ended', at: new Date((AT + 5) * 1000) });
    expect(
      parse(subscriptionEvent('subscription.completed', { status: 'completed' })).change?.period,
    ).toEqual({ kind: 'ended', at: new Date(AT * 1000) });
  });

  it('turns a paid payment link into a pass', () => {
    const event = parse({
      event: 'payment_link.paid',
      created_at: AT,
      payload: { payment_link: { entity: { id: 'plink_1', status: 'paid' } } },
    });
    expect(event.change).toEqual({ ref: 'plink_1', status: 'paid', period: { kind: 'pass-paid' } });
  });

  it('records other events without a change', () => {
    expect(
      parse({ event: 'payment.failed', created_at: AT, payload: { payment: { entity: {} } } })
        .change,
    ).toBeUndefined();
    expect(
      parse(subscriptionEvent('subscription.updated', { status: 'something-new' })).change,
    ).toBeUndefined();
  });

  it('rejects a signed body that is not a Razorpay event', () => {
    expect(() => parse({ hello: 'world' })).toThrow(WebhookSignatureError);
    const rawBody = Buffer.from('not json');
    expect(() =>
      parseRazorpayWebhook(
        rawBody,
        { 'x-razorpay-signature': signRazorpayBody(rawBody, SECRET), 'x-razorpay-event-id': 'e' },
        SECRET,
      ),
    ).toThrow(WebhookSignatureError);
  });
});
