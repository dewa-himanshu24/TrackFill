import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import { registerHealthRoutes } from './routes/health.ts';

const REQUEST_ID_HEADER = 'x-request-id';

interface AppDependencies {
  readonly logger: FastifyBaseLogger;
}

/** Builds the HTTP app from its dependencies; `main.ts` is the only caller outside tests. */
export function buildApp(deps: AppDependencies): FastifyInstance {
  const app = Fastify({
    loggerInstance: deps.logger,
    requestIdHeader: REQUEST_ID_HEADER,
    genReqId: () => randomUUID(),
  });

  app.addHook('onSend', async (request, reply) => {
    reply.header(REQUEST_ID_HEADER, request.id);
  });

  registerHealthRoutes(app);
  return app;
}
