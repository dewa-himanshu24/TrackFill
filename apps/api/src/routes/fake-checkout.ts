import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import type { FakeBillingProvider, FakeDelivery } from '../billing/fake.ts';
import { NotFoundError } from '../errors.ts';
import type { BillingWebhooks } from '../services/billing-webhooks.ts';

const params = z.object({ ref: z.string().regex(/^[a-z]+_fake[0-9a-f]+$/u) });

function page(ref: string, kind: string): string {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Fake checkout</title>
<meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="font-family: system-ui, sans-serif; max-width: 32rem; margin: 3rem auto; padding: 0 1rem">
<h1>Fake checkout</h1>
<p>This page stands in for Razorpay's hosted checkout in development and tests. No money moves.</p>
<p>Paying for: <strong>${kind}</strong> <code>${ref}</code></p>
<form method="post" action="/api/v1/test/billing/checkout/${ref}/pay"><button type="submit">Pay</button></form>
<form method="post" action="/api/v1/test/billing/checkout/${ref}/fail" style="margin-top: 1rem"><button type="submit">Decline payment</button></form>
</body>
</html>`;
}

/**
 * The fake provider's hosted page and controls (ADR 0021). Registered only with
 * BILLING_DRIVER=fake, which `src/env.ts` refuses in production. Paying sends signed events
 * through the same webhook handling as Razorpay's.
 */
export async function registerFakeCheckoutRoutes(
  app: FastifyInstance,
  options: { provider: FakeBillingProvider; webhooks: BillingWebhooks; webOrigin: string },
): Promise<void> {
  const { provider, webhooks, webOrigin } = options;
  const refOf = (raw: unknown) => {
    const parsed = params.safeParse(raw);
    if (!parsed.success || !provider.has(parsed.data.ref)) {
      throw new NotFoundError('No such fake checkout');
    }
    return parsed.data.ref;
  };
  const deliver = async (deliveries: FakeDelivery[]) => {
    for (const delivery of deliveries) await webhooks.handle(delivery.rawBody, delivery.headers);
  };

  await app.register((scope, _options, done) => {
    // The page's forms post no fields; accept their content type and ignore the body.
    scope.addContentTypeParser(
      'application/x-www-form-urlencoded',
      { parseAs: 'string' },
      (_request, _body, next) => {
        next(null, {});
      },
    );
    const hide = { schema: { hide: true } };

    scope.get('/api/v1/test/billing/checkout/:ref', hide, async (request, reply) => {
      const ref = refOf(request.params);
      // Helmet's no-referrer makes the browser send "Origin: null" on form posts, which the CSRF
      // check refuses. same-origin keeps the real origin on this page's own forms only.
      return reply
        .header('referrer-policy', 'same-origin')
        .type('text/html; charset=utf-8')
        .send(page(ref, ref.startsWith('sub_') ? 'Pro subscription' : 'Pro, 3 months'));
    });

    scope.post('/api/v1/test/billing/checkout/:ref/pay', hide, async (request, reply) => {
      await deliver(provider.pay(refOf(request.params)));
      return reply.redirect(`${webOrigin}/billing?checkout=done`, 303);
    });

    scope.post('/api/v1/test/billing/checkout/:ref/fail', hide, async (request, reply) => {
      await deliver(provider.fail(refOf(request.params)));
      return reply.redirect(`${webOrigin}/billing?checkout=failed`, 303);
    });

    // Ends a subscription now, as Razorpay does when it completes (E2E downgrade).
    scope.post('/api/v1/test/billing/subscriptions/:ref/end', hide, async (request, reply) => {
      await deliver(provider.end(refOf(request.params)));
      return reply.status(204).send();
    });
    done();
  });
}
