import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { FastifyInstance } from 'fastify';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';

/** OpenAPI generated from the zod route schemas; the UI at /docs is not served in production. */
export async function registerDocs(app: FastifyInstance, serveUi: boolean): Promise<void> {
  await app.register(swagger, {
    openapi: {
      info: { title: 'TrackFill API', version: '1.0.0' },
      components: {
        securitySchemes: {
          session: { type: 'apiKey', in: 'cookie', name: 'better-auth.session_token' },
        },
      },
    },
    transform: jsonSchemaTransform,
  });
  if (serveUi) await app.register(swaggerUi, { routePrefix: '/docs', staticCSP: true });
}
