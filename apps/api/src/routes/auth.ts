import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';

import type { AuthPort, TestAuthPort, TestSignInCookie } from '../auth/auth.ts';
import { AUTH_BASE_PATH } from '../auth/better-auth.ts';

/** Copies Node request headers into a fetch `Headers`. */
export function toFetchHeaders(request: FastifyRequest): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) headers.append(name, item);
  }
  return headers;
}

/** Mounts Better Auth's handler under /api/auth (sign-in, callback, session, sign-out). */
export function registerAuthRoutes(app: FastifyInstance, auth: AuthPort, webOrigin: string): void {
  app.route({
    method: ['GET', 'POST'],
    url: `${AUTH_BASE_PATH}/*`,
    schema: { hide: true },
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    async handler(request, reply) {
      const hasBody = request.method !== 'GET' && request.body !== undefined;
      const response = await auth.handle(
        new Request(new URL(request.url, webOrigin), {
          method: request.method,
          headers: toFetchHeaders(request),
          ...(hasBody ? { body: JSON.stringify(request.body) } : {}),
        }),
      );
      reply.status(response.status);
      for (const [name, value] of response.headers) {
        if (name !== 'set-cookie') reply.header(name, value);
      }
      const cookies = response.headers.getSetCookie();
      if (cookies.length > 0) reply.header('set-cookie', cookies);
      return reply.send(response.body === null ? null : await response.text());
    },
  });
}

export const authProvidersSchema = z.object({
  google: z.boolean(),
  testSignIn: z.boolean(),
});

/** GET /api/v1/auth/providers (public): which sign-in methods this server offers. */
export function registerAuthProviderRoutes(
  app: FastifyInstance,
  providers: z.infer<typeof authProvidersSchema>,
): void {
  app.get(
    '/api/v1/auth/providers',
    { schema: { tags: ['account'], response: { 200: authProvidersSchema } } },
    () => providers,
  );
}

const testSignInBodySchema = z.object({
  email: z.email().default(() => `user-${crypto.randomUUID()}@example.com`),
  name: z.string().min(1).max(100).default('Test User'),
});

function serializeCookie(cookie: TestSignInCookie): string {
  const sameSite = cookie.sameSite.charAt(0).toUpperCase() + cookie.sameSite.slice(1);
  return [
    `${cookie.name}=${cookie.value}`,
    `Path=${cookie.path}`,
    `SameSite=${sameSite}`,
    ...(cookie.httpOnly ? ['HttpOnly'] : []),
    ...(cookie.secure ? ['Secure'] : []),
    ...(cookie.expires === undefined ? [] : [`Expires=${cookie.expires.toUTCString()}`]),
  ].join('; ');
}

/** POST /api/v1/test/sign-in, registered only when TEST_AUTH is on (ADR 0010). */
export function registerTestAuthRoutes(app: FastifyInstance, testAuth: TestAuthPort): void {
  app.post('/api/v1/test/sign-in', { schema: { hide: true } }, async (request, reply) => {
    const body = testSignInBodySchema.parse(request.body ?? {});
    const { userId, cookies } = await testAuth.signIn(body);
    reply.header('set-cookie', cookies.map(serializeCookie));
    return reply.status(201).send({ userId });
  });
}
