import { randomUUID } from 'node:crypto';

import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import type { Redis } from 'ioredis';

import type { AuthPort, TestAuthPort } from './auth/auth.ts';
import { registerDocs } from './plugins/docs.ts';
import { registerErrorHandler } from './plugins/error-handler.ts';
import { registerSecurity } from './plugins/security.ts';
import {
  registerAuthProviderRoutes,
  registerAuthRoutes,
  registerTestAuthRoutes,
} from './routes/auth.ts';
import {
  requireAuthentication,
  sessionAuthenticator,
  sessionOrBearerAuthenticator,
} from './routes/authenticate.ts';
import { registerExtensionCodeRoute, registerExtensionTokenRoutes } from './routes/extension.ts';
import { type ReadinessChecks, registerHealthRoutes } from './routes/health.ts';
import { registerJobRoutes } from './routes/jobs.ts';
import { registerMeRoutes } from './routes/me.ts';
import { registerProfileRoutes } from './routes/profile.ts';
import { registerReminderRoutes } from './routes/reminders.ts';
import type { AccountService } from './services/account-service.ts';
import type { ExtensionAuthService } from './services/extension-auth-service.ts';
import type { JobsService } from './services/jobs-service.ts';
import type { ProfileService } from './services/profile-service.ts';
import type { RemindersService } from './services/reminders-service.ts';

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
  readonly profile: ProfileService;
  readonly account: AccountService;
  readonly reminders: RemindersService;
  readonly extensionAuth: ExtensionAuthService;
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
  registerAuthRoutes(app, deps.auth, {
    webOrigin: deps.config.webOrigin,
    // Signing out of the web app signs every connected extension out too (PROMPT.md §7.5).
    onSignOut: (userId) => deps.extensionAuth.revokeAll(userId),
  });
  registerAuthProviderRoutes(app, {
    google: deps.config.googleSignIn,
    testSignIn: deps.testAuth !== undefined,
  });
  if (deps.testAuth !== undefined) registerTestAuthRoutes(app, deps.testAuth);

  registerExtensionTokenRoutes(app, deps.extensionAuth);

  // Web app and extension (session cookie or extension bearer token).
  await app.register((scope, _options, done) => {
    requireAuthentication(scope, sessionOrBearerAuthenticator(deps.auth, deps.extensionAuth));
    registerMeRoutes(scope, deps.account);
    registerJobRoutes(scope, deps.jobs);
    registerProfileRoutes(scope, deps.profile);
    registerReminderRoutes(scope, deps.reminders);
    done();
  });

  // Web app only: an extension token can't mint codes for another extension.
  await app.register((scope, _options, done) => {
    requireAuthentication(scope, sessionAuthenticator(deps.auth));
    registerExtensionCodeRoute(scope, deps.extensionAuth);
    done();
  });

  return app;
}
