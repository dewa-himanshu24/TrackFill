import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance } from 'fastify';
import type { Redis } from 'ioredis';

import { ForbiddenError } from '../errors.ts';
import { hasBearerToken } from '../routes/authenticate.ts';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface SecurityOptions {
  /** The only browser origin allowed to make state-changing requests (ADR 0010). */
  readonly webOrigin: string;
  /** Shared store for rate limits; tests leave it out and get an in-memory store. */
  readonly rateLimitRedis?: Redis | undefined;
  /** Requests per minute per client. */
  readonly rateLimitMax?: number;
}

export async function registerSecurity(
  app: FastifyInstance,
  options: SecurityOptions,
): Promise<void> {
  await app.register(helmet, { global: true });

  // Only JSON bodies: text/plain is a "simple" content type that cross-site forms can send.
  app.removeContentTypeParser('text/plain');

  // CSRF defence for cookie sessions (ADR 0010): a state-changing request from a browser must come
  // from the web app's origin. Requests with no Origin (curl, server-to-server) carry no cookies
  // from a browser, so they are left to normal authentication. Bearer requests (the extension) are
  // authenticated by their token alone, which a cross-site page can't attach (ADR 0011).
  app.addHook('onRequest', (request, _reply, done) => {
    const checked =
      !SAFE_METHODS.has(request.method) &&
      request.url.startsWith('/api/') &&
      !hasBearerToken(request) &&
      !request.url.startsWith('/api/v1/extension/token') &&
      !request.url.startsWith('/api/v1/extension/revoke');
    const origin = request.headers.origin;
    const crossSite =
      (origin !== undefined && origin !== options.webOrigin) ||
      request.headers['sec-fetch-site'] === 'cross-site';
    done(checked && crossSite ? new ForbiddenError('Cross-site request blocked') : undefined);
  });

  await app.register(rateLimit, {
    global: true,
    max: options.rateLimitMax ?? 300,
    timeWindow: '1 minute',
    ...(options.rateLimitRedis === undefined
      ? {}
      : { redis: options.rateLimitRedis, nameSpace: 'rate-limit:' }),
    allowList: (request) => request.url === '/healthz' || request.url === '/readyz',
    // If Redis is down, serve the request unlimited rather than fail it; /readyz reports Redis.
    skipOnError: true,
  });
}
