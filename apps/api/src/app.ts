import { randomUUID } from 'node:crypto';

import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import type { Redis } from 'ioredis';

import type { AuthPort, TestAuthPort } from './auth/auth.ts';
import { registerDocs } from './plugins/docs.ts';
import { registerErrorHandler } from './plugins/error-handler.ts';
import { registerSecurity } from './plugins/security.ts';
import type { UsersRepository } from './repositories/users-repository.ts';
import {
  registerAuthProviderRoutes,
  registerAuthRoutes,
  registerTestAuthRoutes,
} from './routes/auth.ts';
import { requireAuthentication } from './routes/authenticate.ts';
import { type ReadinessChecks, registerHealthRoutes } from './routes/health.ts';
import { registerJobRoutes } from './routes/jobs.ts';
import { registerMeRoutes } from './routes/me.ts';
import type { JobsService } from './services/jobs-service.ts';

const REQUEST_ID_HEADER = 'x-request-id';

export interface AppDependencies {
  readonly logger: FastifyBaseLogger;
  readonly config: {
    readonly webOrigin: string;
    /** Serve the OpenAPI UI at /docs (not in production). */
    readonly serveDocs: boolean;
    readonly rateLimitMax?: number;
    /** Whether a Google OAuth client is configured. */
    readonly googleSignIn: boolean;
  };
  readonly readiness: ReadinessChecks;
  readonly rateLimitRedis?: Redis | undefined;
  readonly auth: AuthPort;
  /** Present only with TEST_AUTH in NODE_ENV=test (ADR 0010). */
  readonly testAuth?: TestAuthPort | undefined;
  readonly jobs: JobsService;
  readonly users: UsersRepository;
}

/**
 * Builds the HTTP app from its dependencies. `container.ts` creates the real ones; tests pass
 * fakes or containers. Nothing in here reads the environment.
 */
export async function buildApp(deps: AppDependencies): Promise<FastifyInstance> {
  const app = Fastify({
    loggerInstance: deps.logger,
    requestIdHeader: REQUEST_ID_HEADER,
    genReqId: () => randomUUID(),
    bodyLimit: 256 * 1024,
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.addHook('onSend', async (request, reply) => {
    reply.header(REQUEST_ID_HEADER, request.id);
  });

  registerErrorHandler(app);
  await registerSecurity(app, {
    webOrigin: deps.config.webOrigin,
    rateLimitRedis: deps.rateLimitRedis,
    ...(deps.config.rateLimitMax === undefined ? {} : { rateLimitMax: deps.config.rateLimitMax }),
  });
  await registerDocs(app, deps.config.serveDocs);

  registerHealthRoutes(app, deps.readiness);
  registerAuthRoutes(app, deps.auth, deps.config.webOrigin);
  registerAuthProviderRoutes(app, {
    google: deps.config.googleSignIn,
    testSignIn: deps.testAuth !== undefined,
  });
  if (deps.testAuth !== undefined) registerTestAuthRoutes(app, deps.testAuth);

  await app.register((scope, _options, done) => {
    requireAuthentication(scope, deps.auth);
    registerMeRoutes(scope, deps.users);
    registerJobRoutes(scope, deps.jobs);
    done();
  });

  return app;
}
