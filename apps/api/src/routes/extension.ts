import {
  extensionCodeSchema,
  extensionRevokeRequestSchema,
  extensionTokenRequestSchema,
  extensionTokensSchema,
  problemSchema,
} from '@trackfill/shared';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { ExtensionAuthService } from '../services/extension-auth-service.ts';
import { currentUserId } from './authenticate.ts';

const tags = ['extension'];

/** POST /api/v1/extension/codes: a one-time code for the signed-in web user (cookie only). */
export function registerExtensionCodeRoute(
  app: FastifyInstance,
  extension: ExtensionAuthService,
): void {
  app.withTypeProvider<ZodTypeProvider>().post(
    '/api/v1/extension/codes',
    {
      schema: {
        tags,
        security: [{ session: [] }],
        summary: 'Create a one-time code to connect the extension (ADR 0011)',
        response: { 201: extensionCodeSchema, 401: problemSchema, 403: problemSchema },
      },
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (request, reply) =>
      reply.status(201).send(await extension.issueCode(currentUserId(request))),
  );
}

/** Public token endpoints: exchange a code or refresh token, and revoke (extension sign-out). */
export function registerExtensionTokenRoutes(
  app: FastifyInstance,
  extension: ExtensionAuthService,
): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  routes.post(
    '/api/v1/extension/token',
    {
      schema: {
        tags,
        summary: 'Exchange a connect code or a refresh token for new extension tokens',
        body: extensionTokenRequestSchema,
        response: { 200: extensionTokensSchema, 400: problemSchema, 401: problemSchema },
      },
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    (request) => extension.exchange(request.body),
  );

  routes.post(
    '/api/v1/extension/revoke',
    {
      schema: {
        tags,
        summary: "Sign the extension out: revoke its refresh token's sign-in",
        body: extensionRevokeRequestSchema,
        response: { 204: z.null(), 400: problemSchema },
      },
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      await extension.revoke(request.body.refreshToken);
      return reply.status(204).send(null);
    },
  );
}
