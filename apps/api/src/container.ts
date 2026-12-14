/**
 * Composition root: creates the real dependencies from validated config. The only place that
 * knows which implementation backs each port.
 */
import { sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { Redis } from 'ioredis';

import type { AppDependencies } from './app.ts';
import { createAuth } from './auth/better-auth.ts';
import { systemClock } from './clock.ts';
import { createDatabase } from './db/client.ts';
import type { ApiEnv } from './env.ts';
import { createEventBus } from './events.ts';
import { createRedisExtensionCodeStore } from './extension-codes.ts';
import { createRedisIdempotencyStore } from './idempotency.ts';
import { generateId } from './ids.ts';
import { createExtensionTokensRepository } from './repositories/extension-tokens-repository.ts';
import { createJobsUnitOfWork } from './repositories/jobs-repository.ts';
import { createUsersRepository } from './repositories/users-repository.ts';
import { createExtensionAuthService } from './services/extension-auth-service.ts';
import { createJobsService } from './services/jobs-service.ts';

export interface Container {
  readonly deps: AppDependencies;
  close(): Promise<void>;
}

export function createContainer(env: ApiEnv, logger: FastifyBaseLogger): Container {
  const database = createDatabase(env.DATABASE_URL);
  // Commands wait for the connection (offline queue) but give up after two retries.
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2 });
  redis.on('error', (error: unknown) => {
    logger.warn({ err: error }, 'redis connection error');
  });

  const events = createEventBus(logger);
  events.subscribe('job.stageChanged', (event) => {
    logger.info({ jobId: event.jobId, from: event.from, to: event.to }, 'job stage changed');
  });

  const { auth, testAuth } = createAuth({
    db: database.db,
    secret: env.BETTER_AUTH_SECRET,
    webOrigin: env.WEB_ORIGIN,
    google:
      env.GOOGLE_CLIENT_ID === undefined || env.GOOGLE_CLIENT_SECRET === undefined
        ? undefined
        : { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET },
    testAuth: env.TEST_AUTH,
    generateId,
  });

  const jobs = createJobsService({
    unitOfWork: createJobsUnitOfWork(database.db),
    idempotency: createRedisIdempotencyStore(redis),
    events,
    clock: systemClock,
    generateId,
  });

  return {
    deps: {
      logger,
      config: {
        webOrigin: env.WEB_ORIGIN,
        serveDocs: env.NODE_ENV !== 'production',
        googleSignIn: env.GOOGLE_CLIENT_ID !== undefined,
      },
      readiness: {
        database: () => database.db.execute(sql`select 1`),
        redis: () => redis.ping(),
      },
      rateLimitRedis: redis,
      auth,
      testAuth,
      jobs,
      users: createUsersRepository(database.db),
      extensionAuth: createExtensionAuthService({
        repository: createExtensionTokensRepository(database.db),
        codes: createRedisExtensionCodeStore(redis),
        clock: systemClock,
        generateId,
      }),
    },
    async close() {
      await events.settle();
      await database.close();
      redis.disconnect();
    },
  };
}
