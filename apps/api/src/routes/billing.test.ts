import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from '../app.ts';
import { signRazorpayBody } from '../billing/razorpay-webhook.ts';
import { FAKE_WEBHOOK_SECRET } from '../billing/fake.ts';
import { addCustomer, refOf } from '../testing/billing-helpers.ts';
import { createHarness, fakeAppDependencies, userId } from '../testing/fakes.ts';

const ORIGIN = 'http://localhost:5173';
const alice = userId(1);
const signedIn = { cookie: `test-user=${alice}`, origin: ORIGIN };
let server: FastifyInstance | undefined;

async function start(options: { fake?: boolean } = {}) {
  const harness = createHarness();
  addCustomer(harness, alice);
  server = await buildApp(
    fakeAppDependencies({
      jobs: harness.jobs,
      billing: harness.billing,
      webhooks: harness.webhooks,
      fakeBilling: options.fake === false ? undefined : harness.billingProvider,
    }),
  );
  return { server, harness };
}

afterEach(async () => {
  await server?.close();
  server = undefined;
});

const checkout = (app: FastifyInstance, option = 'monthly') =>
  app.inject({
    method: 'POST',
    url: '/api/v1/billing/checkout',
    headers: signedIn,
    payload: { option },
  });

describe('billing routes', () => {
  it('need a signed-in user', async () => {
    const { server } = await start();
    expect((await server.inject({ method: 'GET', url: '/api/v1/billing' })).statusCode).toBe(401);
  });

  it('start a checkout and report the plan', async () => {
    const { server } = await start();
    const started = await checkout(server);
    expect(started.statusCode).toBe(201);
    expect(started.json<{ url: string }>().url).toContain('/api/v1/test/billing/checkout/sub_fake');
    const summary = await server.inject({
      method: 'GET',
      url: '/api/v1/billing',
      headers: signedIn,
    });
    expect(summary.json()).toMatchObject({ plan: 'free', activeJobs: { count: 0, limit: 30 } });
  });

  it('answer the free limit with a plan-limit problem', async () => {
    const { server, harness } = await start();
    for (let index = 0; index < 30; index += 1) {
      await harness.jobs.create(alice, {
        title: `Job ${String(index)}`,
        company: 'Acme',
        source: 'manual',
        stage: 'saved',
      });
    }
    const response = await server.inject({
      method: 'POST',
      url: '/api/v1/jobs',
      headers: signedIn,
      payload: { title: 'One more', company: 'Acme', source: 'manual', stage: 'saved' },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ type: 'https://trackfill.app/problems/plan-limit' });
  });
});

describe('the webhook endpoint', () => {
  async function paidPass() {
    const started = await start();
    const { url } = (await checkout(started.server, 'pass')).json<{ url: string }>();
    const ref = refOf(url);
    // Whitespace Razorpay might send: the signature covers these exact bytes.
    const body = `{ "event": "payment_link.paid",  "created_at": ${String(Math.floor(Date.now() / 1000))},
      "payload": { "payment_link": { "entity": { "id": "${ref}", "status": "paid" } } } }`;
    return { ...started, body };
  }

  const post = (app: FastifyInstance, body: string, signature: string, eventId = 'evt_route_1') =>
    app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/razorpay',
      headers: {
        'content-type': 'application/json',
        'x-razorpay-signature': signature,
        'x-razorpay-event-id': eventId,
      },
      payload: body,
    });

  it('verifies the raw body and applies the event once', async () => {
    const { server, body } = await paidPass();
    const signature = signRazorpayBody(body, FAKE_WEBHOOK_SECRET);
    const first = await post(server, body, signature);
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ received: true });
    expect((await post(server, body, signature)).statusCode).toBe(200);
    const summary = await server.inject({
      method: 'GET',
      url: '/api/v1/billing',
      headers: signedIn,
    });
    expect(summary.json()).toMatchObject({
      plan: 'pro',
      subscription: { kind: 'pass', status: 'paid' },
    });
  });

  it('answers 400 to a bad signature and stores nothing', async () => {
    const { server, harness, body } = await paidPass();
    const response = await post(server, body, signRazorpayBody(body, 'wrong-secret'));
    expect(response.statusCode).toBe(400);
    expect(harness.billingStore.events.size).toBe(0);
  });
});

describe('the fake hosted checkout', () => {
  it('shows a page and pays with a click, then returns to Billing', async () => {
    const { server } = await start();
    const { url } = (await checkout(server, 'yearly')).json<{ url: string }>();
    const path = new URL(url).pathname;
    const page = await server.inject({ method: 'GET', url: path });
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
    expect(page.body).toContain('Fake checkout');
    expect(page.headers['referrer-policy']).toBe('same-origin');

    const paid = await server.inject({
      method: 'POST',
      url: `${path}/pay`,
      headers: { origin: ORIGIN, 'content-type': 'application/x-www-form-urlencoded' },
      payload: '',
    });
    expect(paid.statusCode).toBe(303);
    expect(paid.headers.location).toBe(`${ORIGIN}/billing?checkout=done`);
    const summary = await server.inject({
      method: 'GET',
      url: '/api/v1/billing',
      headers: signedIn,
    });
    expect(summary.json()).toMatchObject({ plan: 'pro', subscription: { interval: 'year' } });

    const ended = await server.inject({
      method: 'POST',
      url: `/api/v1/test/billing/subscriptions/${refOf(url)}/end`,
    });
    expect(ended.statusCode).toBe(204);
    const after = await server.inject({ method: 'GET', url: '/api/v1/billing', headers: signedIn });
    expect(after.json()).toMatchObject({ plan: 'free' });
  });

  it('declines a payment and 404s unknown checkouts', async () => {
    const { server } = await start();
    const { url } = (await checkout(server)).json<{ url: string }>();
    const failed = await server.inject({
      method: 'POST',
      url: `${new URL(url).pathname}/fail`,
      headers: { origin: ORIGIN, 'content-type': 'application/x-www-form-urlencoded' },
      payload: '',
    });
    expect(failed.headers.location).toBe(`${ORIGIN}/billing?checkout=failed`);
    expect(
      (await server.inject({ method: 'GET', url: '/api/v1/test/billing/checkout/sub_fake00' }))
        .statusCode,
    ).toBe(404);
  });

  it('does not exist with the Razorpay driver', async () => {
    const { server } = await start({ fake: false });
    const { url } = (await checkout(server)).json<{ url: string }>();
    expect((await server.inject({ method: 'GET', url: new URL(url).pathname })).statusCode).toBe(
      404,
    );
  });
});
