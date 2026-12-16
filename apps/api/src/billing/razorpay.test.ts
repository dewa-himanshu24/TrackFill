import { describe, expect, it } from 'vitest';

import { createRazorpayProvider, RazorpayError } from './razorpay.ts';

interface Recorded {
  readonly url: string;
  readonly method: string;
  readonly authorization: string | null;
  readonly body: unknown;
}

/** A stand-in for Razorpay's API, answering in its documented response shapes. No network. */
function recordingFetch(answer: (url: string) => { status: number; body: unknown }) {
  const calls: Recorded[] = [];
  const fetchStub: typeof fetch = (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      method: init?.method ?? 'GET',
      authorization: headers.get('authorization'),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    const { status, body } = answer(url);
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  };
  return { calls, fetchStub };
}

function provider(answer: (url: string) => { status: number; body: unknown }) {
  const { calls, fetchStub } = recordingFetch(answer);
  return {
    calls,
    razorpay: createRazorpayProvider({
      keyId: 'rzp_test_key',
      keySecret: 'test-secret',
      webhookSecret: 'whsec',
      plans: { month: 'plan_month', year: 'plan_year' },
      returnUrl: 'http://localhost:5173/billing?checkout=done',
      fetch: fetchStub,
    }),
  };
}

const customer = { userId: 'user-1', name: 'Test User', email: 'test@example.com' };

describe('Razorpay provider', () => {
  it('creates a subscription on the plan and returns its hosted page', async () => {
    const { calls, razorpay } = provider(() => ({
      status: 200,
      body: { id: 'sub_123', status: 'created', short_url: 'https://rzp.io/i/abc' },
    }));
    expect(await razorpay.createSubscription(customer, 'year')).toEqual({
      ref: 'sub_123',
      url: 'https://rzp.io/i/abc',
    });
    expect(calls[0]).toMatchObject({
      url: 'https://api.razorpay.com/v1/subscriptions',
      method: 'POST',
      authorization: `Basic ${Buffer.from('rzp_test_key:test-secret').toString('base64')}`,
      body: { plan_id: 'plan_year', total_count: 10, notes: { user_id: 'user-1' } },
    });
  });

  it('sells the pass as a payment link that returns to the billing page', async () => {
    const { calls, razorpay } = provider(() => ({
      status: 200,
      body: { id: 'plink_1', short_url: 'https://rzp.io/i/pass' },
    }));
    await razorpay.createPassPayment(customer, { amountMinor: '59900', currency: 'INR' });
    expect(calls[0]).toMatchObject({
      url: 'https://api.razorpay.com/v1/payment_links',
      body: {
        amount: 59_900,
        currency: 'INR',
        callback_url: 'http://localhost:5173/billing?checkout=done',
      },
    });
  });

  it('cancels at the end of the cycle', async () => {
    const { calls, razorpay } = provider(() => ({ status: 200, body: { status: 'active' } }));
    expect(await razorpay.cancelSubscription('sub_123')).toEqual({ cancelAtPeriodEnd: true });
    expect(calls[0]).toMatchObject({
      url: 'https://api.razorpay.com/v1/subscriptions/sub_123/cancel',
      body: { cancel_at_cycle_end: 1 },
    });
  });

  it('lists paid invoices newest first', async () => {
    const { razorpay } = provider(() => ({
      status: 200,
      body: {
        items: [
          {
            id: 'inv_1',
            amount: 24_900,
            currency: 'INR',
            status: 'paid',
            issued_at: 1_700_000_000,
            short_url: 'https://rzp.io/i/1',
          },
          {
            id: 'inv_2',
            amount: 24_900,
            currency: 'INR',
            status: 'paid',
            issued_at: 1_702_000_000,
            short_url: null,
          },
          {
            id: 'inv_3',
            amount: 24_900,
            currency: 'INR',
            status: 'issued',
            issued_at: 1_703_000_000,
          },
        ],
      },
    }));
    const invoices = await razorpay.listInvoices(['sub_123']);
    expect(invoices.map((invoice) => invoice.id)).toEqual(['inv_2', 'inv_1']);
    expect(invoices[1]).toMatchObject({
      amount: { amountMinor: '24900', currency: 'INR' },
      url: 'https://rzp.io/i/1',
    });
  });

  it('fails on an error status or an unexpected response, without the body', async () => {
    const failing = provider(() => ({
      status: 401,
      body: { error: { description: 'secret detail' } },
    }));
    await expect(failing.razorpay.cancelSubscription('sub_1')).rejects.toThrow(
      new RazorpayError('Razorpay /subscriptions/sub_1/cancel answered 401'),
    );
    const odd = provider(() => ({ status: 200, body: { nope: true } }));
    await expect(odd.razorpay.createSubscription(customer, 'month')).rejects.toThrow(RazorpayError);
  });
});
