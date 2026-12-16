import { problemSchema } from '@trackfill/shared';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { BillingWebhooks } from '../services/billing-webhooks.ts';

/**
 * Payment webhooks (ADR 0022), outside session auth: the signature authenticates them. The body
 * is kept raw, because the signature covers the exact bytes Razorpay sent.
 */
export async function registerWebhookRoutes(
  app: FastifyInstance,
  webhooks: BillingWebhooks,
): Promise<void> {
  await app.register((scope, _options, done) => {
    scope.removeContentTypeParser('application/json');
    scope.addContentTypeParser(
      'application/json',
      { parseAs: 'buffer' },
      (_request, body, next) => {
        next(null, body);
      },
    );
    scope.withTypeProvider<ZodTypeProvider>().post(
      '/api/v1/webhooks/razorpay',
      {
        schema: {
          tags: ['webhooks'],
          summary: 'Razorpay events, signed with the webhook secret',
          response: { 200: z.object({ received: z.literal(true) }), 400: problemSchema },
        },
      },
      async (request) => {
        await webhooks.handle(request.body as Buffer, request.headers);
        return { received: true as const };
      },
    );
    done();
  });
}
