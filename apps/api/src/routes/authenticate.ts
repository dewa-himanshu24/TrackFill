import type { UserId } from '@trackfill/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { AuthPort } from '../auth/auth.ts';
import { UnauthenticatedError } from '../errors.ts';
import type { ExtensionAuthService } from '../services/extension-auth-service.ts';
import { toFetchHeaders } from './auth.ts';

const USER_ID = Symbol('userId');

interface AuthenticatedRequest extends FastifyRequest {
  [USER_ID]?: UserId;
}

/** Finds the user a request is made by, or null. */
export type Authenticator = (request: FastifyRequest) => Promise<UserId | null>;

const BEARER = /^Bearer ([\w-]+)$/u;

/** Whether the request authenticates with an extension token rather than cookies (ADR 0011). */
export function hasBearerToken(request: FastifyRequest): boolean {
  return request.headers.authorization?.startsWith('Bearer ') ?? false;
}

/** Web app requests: the cookie session only. */
export function sessionAuthenticator(auth: AuthPort): Authenticator {
  return (request) => auth.getUserId(toFetchHeaders(request));
}

/**
 * Web app or extension: a request with `Authorization: Bearer` is authenticated by that extension
 * token alone and never falls back to cookies; any other request by its session cookie.
 */
export function sessionOrBearerAuthenticator(
  auth: AuthPort,
  extension: ExtensionAuthService,
): Authenticator {
  const session = sessionAuthenticator(auth);
  return async (request) => {
    if (!hasBearerToken(request)) return session(request);
    const token = BEARER.exec(request.headers.authorization ?? '')?.[1];
    return token === undefined ? null : extension.authenticate(token);
  };
}

/**
 * Every route registered on `scope` requires a signed-in user: authorization denies by default.
 * Call inside an encapsulated plugin so it does not leak to public routes.
 */
export function requireAuthentication(scope: FastifyInstance, authenticate: Authenticator): void {
  scope.addHook('preHandler', async (request: AuthenticatedRequest) => {
    const userId = await authenticate(request);
    if (userId === null) throw new UnauthenticatedError('Sign in to continue');
    request[USER_ID] = userId;
  });
}

export function currentUserId(request: FastifyRequest): UserId {
  const userId = (request as AuthenticatedRequest)[USER_ID];
  if (userId === undefined) throw new UnauthenticatedError('Sign in to continue');
  return userId;
}
