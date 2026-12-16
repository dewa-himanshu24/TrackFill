/**
 * Plans, checkout and payment webhooks on real Postgres (ADRs 0020-0022), with the fake provider:
 * success, failure, duplicate delivery, bad signature and out-of-order events, and the free-plan
 * limits before and after Pro.
 */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { subscriptions, webhookEvents } from '@trackfill/db';

import { FAKE_WEBHOOK_SECRET } from '../../src/billing/fake.ts';
import { signRazorpayBody } from '../../src/billing/razorpay-webhook.ts';
import { type Api, signIn, type SignedInUser, startApi, WEB_ORIGIN } from './harness.ts';

let api: Api;

beforeAll(async () => {
  api = await startApi();
});

afterAll(async () => {
  await api.close();
});

const form = { origin: WEB_ORIGIN, 'content-type': 'application/x-www-form-urlencoded' };
const unix = (date = new Date()) => Math.floor(date.getTime() / 1000);

async function checkout(user: SignedInUser, option: string) {
  const response = await api.app.inject({
    method: 'POST',
    url: '/api/v1/billing/checkout',
    headers: user.headers,
    payload: { option },
  });
  expect(response.statusCode).toBe(201);
  const path = new URL(response.json<{ url: string }>().url).pathname;
  return { path, ref: path.split('/').at(-1) ?? '' };
}

const pay = (path: string, outcome: 'pay' | 'fail' = 'pay') =>
  api.app.inject({ method: 'POST', url: `${path}/${outcome}`, headers: form, payload: '' });

const plan = async (user: SignedInUser) =>
  (await api.app.inject({ method: 'GET', url: '/api/v1/me', headers: user.headers })).json<{
    plan: string;
  }>().plan;

function webhook(body: object, eventId: string, secret = FAKE_WEBHOOK_SECRET) {
  const raw = JSON.stringify(body);
  return api.app.inject({
    method: 'POST',
    url: '/api/v1/webhooks/razorpay',
    headers: {
      'content-type': 'application/json',
      'x-razorpay-signature': signRazorpayBody(raw, secret),
      'x-razorpay-event-id': eventId,
    },
    payload: raw,
  });
}

const storedEvents = (eventId: string) =>
  api.database.db.select().from(webhookEvents).where(eq(webhookEvents.eventId, eventId));

const rowFor = async (ref: string) =>
  (await api.database.db.select().from(subscriptions).where(eq(subscriptions.providerRef, ref)))[0];

describe('checkout and webhooks', () => {
  it('grants Pro after payment, and only then', async () => {
    const user = await signIn(api);
    const { path, ref } = await checkout(user, 'monthly');
    expect(await plan(user)).toBe('free');
    expect((await rowFor(ref))?.status).toBe('created');

    const paid = await pay(path);
    expect(paid.statusCode).toBe(303);
    expect(await plan(user)).toBe('pro');
    const row = await rowFor(ref);
    expect(row).toMatchObject({ status: 'active', kind: 'subscription', interval: 'month' });
    expect(row?.currentPeriodEnd?.getTime()).toBeGreaterThan(Date.now() + 27 * 86_400_000);
  });

  it('records a failed payment and grants nothing', async () => {
    const user = await signIn(api);
    const { path, ref } = await checkout(user, 'pass');
    expect((await pay(path, 'fail')).headers.location).toBe(
      `${WEB_ORIGIN}/billing?checkout=failed`,
    );
    expect(await plan(user)).toBe('free');
    expect((await rowFor(ref))?.currentPeriodEnd).toBeNull();
  });

  it('applies a duplicate delivery once', async () => {
    const user = await signIn(api);
    const { ref } = await checkout(user, 'pass');
    const body = {
      event: 'payment_link.paid',
      created_at: unix(),
      payload: { payment_link: { entity: { id: ref, status: 'paid' } } },
    };
    const eventId = `evt_dup_${ref}`;
    expect((await webhook(body, eventId)).statusCode).toBe(200);
    const end = (await rowFor(ref))?.currentPeriodEnd;
    expect((await webhook(body, eventId)).statusCode).toBe(200);
    expect(await storedEvents(eventId)).toHaveLength(1);
    expect((await rowFor(ref))?.currentPeriodEnd).toEqual(end);
    expect(await plan(user)).toBe('pro');
  });

  it('rejects a bad signature and stores nothing', async () => {
    const user = await signIn(api);
    const { ref } = await checkout(user, 'pass');
    const body = {
      event: 'payment_link.paid',
      created_at: unix(),
      payload: { payment_link: { entity: { id: ref, status: 'paid' } } },
    };
    const response = await webhook(body, `evt_forged_${ref}`, 'not-the-secret');
    expect(response.statusCode).toBe(400);
    expect(response.body).not.toContain(ref);
    expect(await storedEvents(`evt_forged_${ref}`)).toHaveLength(0);
    expect(await plan(user)).toBe('free');
  });

  it('applies events in the order they happened, not the order they arrive', async () => {
    const user = await signIn(api);
    const { ref } = await checkout(user, 'monthly');
    const at = unix();
    const subscription = (status: string, extra: object = {}) => ({
      subscription: { entity: { id: ref, status, ...extra } },
    });
    const charged = {
      event: 'subscription.charged',
      created_at: at,
      payload: subscription('active', { current_end: at + 30 * 86_400 }),
    };
    const earlierPending = {
      event: 'subscription.pending',
      created_at: at - 120,
      payload: subscription('pending'),
    };
    const earlierAuthenticated = {
      event: 'subscription.authenticated',
      created_at: at - 300,
      payload: subscription('authenticated'),
    };
    expect((await webhook(charged, `evt_c_${ref}`)).statusCode).toBe(200);
    expect((await webhook(earlierPending, `evt_p_${ref}`)).statusCode).toBe(200);
    expect((await webhook(earlierAuthenticated, `evt_a_${ref}`)).statusCode).toBe(200);
    expect(await rowFor(ref)).toMatchObject({ status: 'active', lastEventAt: new Date(at * 1000) });
    expect(await storedEvents(`evt_p_${ref}`)).toHaveLength(1);
    expect(await plan(user)).toBe('pro');
  });

  it('records unknown event types and ids without failing', async () => {
    const odd = await webhook(
      { event: 'refund.processed', created_at: unix(), payload: { refund: { entity: {} } } },
      'evt_unknown_type',
    );
    expect(odd.statusCode).toBe(200);
    const unknownRef = await webhook(
      {
        event: 'subscription.charged',
        created_at: unix(),
        payload: {
          subscription: {
            entity: { id: 'sub_nobody', status: 'active', current_end: unix() + 100 },
          },
        },
      },
      'evt_unknown_ref',
    );
    expect(unknownRef.statusCode).toBe(200);
    expect(await storedEvents('evt_unknown_type')).toHaveLength(1);
  });

  it('cancels at period end and lists the invoice', async () => {
    const user = await signIn(api);
    const { path } = await checkout(user, 'yearly');
    await pay(path);
    const cancelled = await api.app.inject({
      method: 'POST',
      url: '/api/v1/billing/cancel',
      headers: user.headers,
    });
    expect(cancelled.json()).toMatchObject({
      plan: 'pro',
      subscription: { interval: 'year', cancelAtPeriodEnd: true },
    });
    const invoices = await api.app.inject({
      method: 'GET',
      url: '/api/v1/billing/invoices',
      headers: user.headers,
    });
    expect(invoices.json<{ items: unknown[] }>().items).toHaveLength(1);
  });
});

describe('free-plan limits', () => {
  async function saveJobs(user: SignedInUser, count: number) {
    const ids: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const response = await api.app.inject({
        method: 'POST',
        url: '/api/v1/jobs',
        headers: user.headers,
        payload: { title: `Role ${String(index)}`, company: 'Acme' },
      });
      expect(response.statusCode).toBe(201);
      ids.push(response.json<{ job: { id: string } }>().job.id);
    }
    return ids;
  }

  it('keeps 30 active jobs, then makes the extra ones read-only after Pro ends', async () => {
    const user = await signIn(api);
    await saveJobs(user, 30);
    const refused = await api.app.inject({
      method: 'POST',
      url: '/api/v1/jobs',
      headers: user.headers,
      payload: { title: 'One too many', company: 'Acme' },
    });
    expect(refused.statusCode).toBe(403);
    expect(refused.json()).toMatchObject({ type: 'https://trackfill.app/problems/plan-limit' });

    const { path, ref } = await checkout(user, 'monthly');
    await pay(path);
    const extra = await saveJobs(user, 2);

    const end = await api.app.inject({
      method: 'POST',
      url: `/api/v1/test/billing/subscriptions/${ref}/end`,
    });
    expect(end.statusCode).toBe(204);
    expect(await plan(user)).toBe('free');

    const list = await api.app.inject({
      method: 'GET',
      url: '/api/v1/jobs?sort=updated-desc&limit=100',
      headers: user.headers,
    });
    const jobs = list.json<{ items: { id: string; readOnly: boolean }[] }>().items;
    expect(jobs).toHaveLength(32);
    expect(jobs.filter((job) => job.readOnly)).toHaveLength(2);
    // The two most recently saved are editable; two of the first 30 became read-only.
    expect(jobs.filter((job) => extra.includes(job.id)).every((job) => !job.readOnly)).toBe(true);

    const readOnlyId = jobs.find((job) => job.readOnly)?.id ?? '';
    const edit = await api.app.inject({
      method: 'PATCH',
      url: `/api/v1/jobs/${readOnlyId}`,
      headers: user.headers,
      payload: { notes: 'change' },
    });
    expect(edit.statusCode).toBe(403);
    expect(edit.json()).toMatchObject({ type: 'https://trackfill.app/problems/job-read-only' });
    const archive = await api.app.inject({
      method: 'POST',
      url: `/api/v1/jobs/${readOnlyId}/move`,
      headers: user.headers,
      payload: { stage: 'archived', afterId: null },
    });
    expect(archive.statusCode).toBe(200);
  });
});
