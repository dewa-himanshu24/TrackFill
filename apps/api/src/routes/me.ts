import { currentUserSchema, problemSchema, updateMeInputSchema } from '@trackfill/shared';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';

import type { AccountService } from '../services/account-service.ts';
import { currentUserId } from './authenticate.ts';

const tags = ['account'];
const security = [{ session: [] }, { bearer: [] }];

export function registerMeRoutes(app: FastifyInstance, account: AccountService): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();

  routes.get(
    '/api/v1/me',
    {
      schema: {
        tags,
        security,
        summary: 'The signed-in user',
        response: { 200: currentUserSchema, 401: problemSchema },
      },
    },
    (request) => account.get(currentUserId(request)),
  );

  routes.patch(
    '/api/v1/me',
    {
      schema: {
        tags,
        security,
        summary: 'Change the time zone or the reminder email setting',
        body: updateMeInputSchema,
        response: { 200: currentUserSchema, 400: problemSchema, 401: problemSchema },
      },
    },
    (request) => account.update(currentUserId(request), request.body),
  );
}
