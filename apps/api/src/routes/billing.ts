import {
  billingSummarySchema,
  checkoutInputSchema,
  checkoutResultSchema,
  invoiceListSchema,
  problemSchema,
} from '@trackfill/shared';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { BillingService } from '../services/billing-service.ts';
import { currentUserId } from './authenticate.ts';

const errors = { 400: problemSchema, 401: problemSchema, 403: problemSchema, 409: problemSchema };
const tags = ['billing'];
const security = [{ session: [] }];

/** Plan, checkout, cancel and invoices (ADR 0021). Web app only (session cookie). */
export function registerBillingRoutes(app: FastifyInstance, billing: BillingService): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();

  routes.get(
    '/api/v1/billing',
    {
      schema: {
        tags,
        security,
        summary: 'The plan, what pays for it, and free-plan usage',
        response: { 200: billingSummarySchema, ...errors },
      },
    },
    (request) => billing.summary(currentUserId(request)),
  );

  routes.post(
    '/api/v1/billing/checkout',
    {
      schema: {
        tags,
        security,
        summary: "Start a checkout; returns the provider's hosted payment page",
        headers: z.object({ 'idempotency-key': z.string().min(8).max(200).optional() }),
        body: checkoutInputSchema,
        response: { 201: checkoutResultSchema, ...errors },
      },
    },
    async (request, reply) => {
      const result = await billing.checkout(
        currentUserId(request),
        request.body,
        request.headers['idempotency-key'],
      );
      return reply.status(201).send(result);
    },
  );

  routes.post(
    '/api/v1/billing/cancel',
    {
      schema: {
        tags,
        security,
        summary: 'Stop renewal; Pro lasts until the paid period ends',
        response: { 200: billingSummarySchema, ...errors },
      },
    },
    (request) => billing.cancel(currentUserId(request)),
  );

  routes.get(
    '/api/v1/billing/invoices',
    {
      schema: {
        tags,
        security,
        summary: 'Paid invoices, fetched live from the provider',
        response: { 200: invoiceListSchema, ...errors },
      },
    },
    (request) => billing.invoices(currentUserId(request)),
  );
}
