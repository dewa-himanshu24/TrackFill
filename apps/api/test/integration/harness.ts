import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { inject } from 'vitest';

import { buildApp } from '../../src/app.ts';
import { type Container, createContainer } from '../../src/container.ts';
import { createDatabase, type DatabaseHandle } from '@trackfill/db';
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
    STORAGE_DRIVER: 'memory',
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

export interface ConnectedExtension {
  readonly accessToken: string;
  readonly refreshToken: string;
  /** Headers for API requests made by the extension: its token and its own origin. */
  readonly headers: Record<string, string>;
}

const randomOctet = () => Math.floor(Math.random() * 254 + 1).toString();

export const EXTENSION_ORIGIN = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';

/** Connects an extension for a signed-in user, as the web app's connect page does (ADR 0011). */
export async function connectExtension(api: Api, user: SignedInUser): Promise<ConnectedExtension> {
  // Each test user connects from their own address, as real users do; otherwise the per-client
  // limit on minting codes (10 a minute) counts every test in the run against one client.
  const remoteAddress = `10.${randomOctet()}.${randomOctet()}.${randomOctet()}`;
  const code = await api.app.inject({
    method: 'POST',
    url: '/api/v1/extension/codes',
    headers: user.headers,
    remoteAddress,
  });
  if (code.statusCode !== 201) throw new Error(`code failed: ${code.body}`);
  const token = await api.app.inject({
    method: 'POST',
    url: '/api/v1/extension/token',
    headers: { origin: EXTENSION_ORIGIN },
    remoteAddress,
    payload: { grantType: 'code', code: code.json<{ code: string }>().code },
  });
  if (token.statusCode !== 200) throw new Error(`token failed: ${token.body}`);
  const tokens = token.json<{ accessToken: string; refreshToken: string }>();
  return {
    ...tokens,
    headers: { authorization: `Bearer ${tokens.accessToken}`, origin: EXTENSION_ORIGIN },
  };
}

/** A signed-in user with Pro, bought through the fake provider's checkout (ADR 0021). */
export async function signInPro(api: Api, name = 'Pro User'): Promise<SignedInUser> {
  const user = await signIn(api, name);
  const started = await api.app.inject({
    method: 'POST',
    url: '/api/v1/billing/checkout',
    headers: user.headers,
    payload: { option: 'monthly' },
  });
  if (started.statusCode !== 201) throw new Error(`checkout failed: ${started.body}`);
  const path = new URL(started.json<{ url: string }>().url).pathname;
  const paid = await api.app.inject({
    method: 'POST',
    url: `${path}/pay`,
    headers: { origin: WEB_ORIGIN, 'content-type': 'application/x-www-form-urlencoded' },
    payload: '',
  });
  if (paid.statusCode !== 303) throw new Error(`payment failed: ${paid.body}`);
  return user;
}
