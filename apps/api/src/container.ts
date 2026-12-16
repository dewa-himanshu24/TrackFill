/**
 * Composition root: creates the real dependencies from validated config. The only place that
 * knows which implementation backs each port.
 */
import { sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { Redis } from 'ioredis';

import type { AppDependencies } from './app.ts';
import { createAuth } from './auth/better-auth.ts';
import { createFakeBillingProvider, type FakeBillingProvider } from './billing/fake.ts';
import type { BillingProvider } from './billing/provider.ts';
import { createRazorpayProvider } from './billing/razorpay.ts';
import { systemClock } from './clock.ts';
import { createFieldCipher, parseKeyring } from './crypto/field-cipher.ts';
import { createDatabase, type Database } from '@trackfill/db';
import type { ApiEnv } from './env.ts';
import { createEventBus } from './events.ts';
import { createRedisExtensionCodeStore } from './extension-codes.ts';
import { createRedisIdempotencyStore, type IdempotencyStore } from './idempotency.ts';
import { generateId } from './ids.ts';
import { createBullReminderScheduler } from './reminder-scheduler.ts';
import { createBillingUnitOfWork } from './repositories/billing-repository.ts';
import { createExtensionTokensRepository } from './repositories/extension-tokens-repository.ts';
import { createJobsUnitOfWork } from './repositories/jobs-repository.ts';
import { hasPro } from './repositories/plan-queries.ts';
import { createProfilesRepository } from './repositories/profiles-repository.ts';
import { createRemindersUnitOfWork } from './repositories/reminders-repository.ts';
import { createUsersRepository } from './repositories/users-repository.ts';
import { createAccountService } from './services/account-service.ts';
import { createBillingService } from './services/billing-service.ts';
import { createBillingWebhooks } from './services/billing-webhooks.ts';
import { createExtensionAuthService } from './services/extension-auth-service.ts';
import { createJobsService } from './services/jobs-service.ts';
import { createProfileService } from './services/profile-service.ts';
import { createRemindersService } from './services/reminders-service.ts';
import {
  createMemoryStorage,
  createS3Storage,
  type ObjectStorage,
} from './storage/object-storage.ts';

export interface Container {
  readonly deps: AppDependencies;
  close(): Promise<void>;
}

function createStorage(env: ApiEnv, logger: FastifyBaseLogger): ObjectStorage {
  if (env.STORAGE_DRIVER === 'memory') return createMemoryStorage();
  const storage = createS3Storage(env.storage);
  // Locally, create the RustFS bucket on first start; production buckets are provisioned (M8).
  if (env.NODE_ENV !== 'production') {
    storage.ensureBucket().catch((error: unknown) => {
      logger.warn({ err: error }, 'could not create the local storage bucket');
    });
  }
  return storage;
}

function createProfile(env: ApiEnv, db: Database, logger: FastifyBaseLogger) {
  return createProfileService({
    repository: createProfilesRepository(db),
    cipher: createFieldCipher(parseKeyring(env.PROFILE_ENCRYPTION_KEYS)),
    storage: createStorage(env, logger),
    clock: systemClock,
    generateId,
  });
}

function createAuthParts(env: ApiEnv, db: Database) {
  return createAuth({
    db,
    secret: env.BETTER_AUTH_SECRET,
    webOrigin: env.WEB_ORIGIN,
    google:
      env.GOOGLE_CLIENT_ID === undefined || env.GOOGLE_CLIENT_SECRET === undefined
        ? undefined
        : { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET },
    testAuth: env.TEST_AUTH,
    generateId,
  });
}

/** Reminders (ADR 0017) and the account settings that reschedule them. */
function createReminderParts(env: ApiEnv, db: Database, logger: FastifyBaseLogger) {
  const scheduler = createBullReminderScheduler(env.REDIS_URL, systemClock);
  const reminders = createRemindersService({
    unitOfWork: createRemindersUnitOfWork(db),
    scheduler,
    clock: systemClock,
    generateId,
    logger,
  });
  const account = createAccountService({
    users: createUsersRepository(db),
    reminders,
    clock: systemClock,
    hasPro: (userId, now) => hasPro(db, userId, now),
  });
  return { scheduler, reminders, account };
}

export function billingProvider(env: ApiEnv): {
  provider: BillingProvider;
  fake?: FakeBillingProvider | undefined;
} {
  if (env.razorpay === undefined) {
    const fake = createFakeBillingProvider({
      webOrigin: env.WEB_ORIGIN,
      clock: systemClock,
      generateId,
    });
    return { provider: fake, fake };
  }
  const returnUrl = `${env.WEB_ORIGIN}/billing?checkout=done`;
  return { provider: createRazorpayProvider({ ...env.razorpay, returnUrl }) };
}

/** Plans and payments (ADRs 0020-0022): Razorpay, or the fake provider outside production. */
function createBillingParts(
  env: ApiEnv,
  db: Database,
  idempotency: IdempotencyStore,
  logger: FastifyBaseLogger,
) {
  const { provider, fake } = billingProvider(env);
  const unitOfWork = createBillingUnitOfWork(db);
  return {
    billing: createBillingService({
      unitOfWork,
      provider,
      idempotency,
      clock: systemClock,
      generateId,
    }),
    webhooks: createBillingWebhooks({
      unitOfWork,
      provider,
      clock: systemClock,
      generateId,
      logger,
    }),
    fakeBilling: fake,
  };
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

  const { auth, testAuth } = createAuthParts(env, database.db);

  const { scheduler, reminders, account } = createReminderParts(env, database.db, logger);

  const idempotency = createRedisIdempotencyStore(redis);
  const jobs = createJobsService({
    unitOfWork: createJobsUnitOfWork(database.db),
    idempotency,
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
      ...createBillingParts(env, database.db, idempotency, logger),
      profile: createProfile(env, database.db, logger),
      account,
      reminders,
      extensionAuth: createExtensionAuthService({
        repository: createExtensionTokensRepository(database.db),
        codes: createRedisExtensionCodeStore(redis),
        clock: systemClock,
        generateId,
      }),
    },
    async close() {
      await events.settle();
      await scheduler.close();
      await database.close();
      redis.disconnect();
    },
  };
}
