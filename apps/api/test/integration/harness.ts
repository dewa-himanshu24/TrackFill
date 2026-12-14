import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { inject } from 'vitest';

import { buildApp } from '../../src/app.ts';
import { type Container, createContainer } from '../../src/container.ts';
import { createDatabase, type DatabaseHandle } from '../../src/db/client.ts';
import { loadApiEnv, LOCAL_AUTH_SECRET } from '../../src/env.ts';
import { createLogger } from '../../src/logger.ts';
import { silentLogger } from '../../src/testing/fakes.ts';

export const WEB_ORIGIN = 'http://localhost:5173';

export interface Api {
  readonly app: FastifyInstance;
  readonly container: Container;
  /** Direct database access, for checking rows and constraints. */
  readonly database: DatabaseHandle;
  close(): Promise<void>;
}

export async function startApi(): Promise<Api> {
  const env = loadApiEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: process.env['TEST_LOG_LEVEL'] ?? 'silent',
    WEB_ORIGIN,
    DATABASE_URL: inject('databaseUrl'),
    REDIS_URL: inject('redisUrl'),
    BETTER_AUTH_SECRET: LOCAL_AUTH_SECRET,
    TEST_AUTH: 'true',
  });
  const logger =
    env.LOG_LEVEL === 'silent'
      ? silentLogger
      : createLogger({ level: env.LOG_LEVEL, service: 'api-it' });
  const container = createContainer(env, logger);
  // Integration tests send far more requests per minute than the production limit allows.
  const app = await buildApp({
    ...container.deps,
    config: { ...container.deps.config, rateLimitMax: 100_000 },
  });
  const database = createDatabase(inject('databaseUrl'));
  return {
    app,
    container,
    database,
    async close() {
      await app.close();
      await container.close();
      await database.close();
    },
  };
}

export interface SignedInUser {
  readonly userId: string;
  readonly headers: Record<string, string>;
}

/** Signs in a new user through the test-only route and returns headers for their requests. */
export async function signIn(api: Api, name = 'Test User'): Promise<SignedInUser> {
  const response = await api.app.inject({
    method: 'POST',
    url: '/api/v1/test/sign-in',
    headers: { origin: WEB_ORIGIN },
    payload: { name, email: `${crypto.randomUUID()}@example.com` },
  });
  if (response.statusCode !== 201) throw new Error(`sign-in failed: ${response.body}`);
  const cookie = cookieHeader(response);
  return {
    userId: response.json<{ userId: string }>().userId,
    headers: { cookie, origin: WEB_ORIGIN },
  };
}

/** Turns Set-Cookie response headers into a Cookie request header. */
function cookieHeader(response: LightMyRequestResponse): string {
  return response.cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; ');
}
