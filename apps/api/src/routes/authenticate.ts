import type { UserId } from '@trackfill/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { AuthPort } from '../auth/auth.ts';
import { UnauthenticatedError } from '../errors.ts';
import { toFetchHeaders } from './auth.ts';

const USER_ID = Symbol('userId');

interface AuthenticatedRequest extends FastifyRequest {
  [USER_ID]?: UserId;
}

/**
 * Every route registered on `scope` requires a signed-in user: authorization denies by default.
 * Call inside an encapsulated plugin so it does not leak to public routes.
 */
export function requireAuthentication(scope: FastifyInstance, auth: AuthPort): void {
  scope.addHook('preHandler', async (request: AuthenticatedRequest) => {
    const userId = await auth.getUserId(toFetchHeaders(request));
    if (userId === null) throw new UnauthenticatedError('Sign in to continue');
    request[USER_ID] = userId;
  });
}

export function currentUserId(request: FastifyRequest): UserId {
  const userId = (request as AuthenticatedRequest)[USER_ID];
  if (userId === undefined) throw new UnauthenticatedError('Sign in to continue');
  return userId;
}
