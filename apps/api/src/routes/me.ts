import { currentUserSchema, problemSchema } from '@trackfill/shared';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';

import { UnauthenticatedError } from '../errors.ts';
import type { UsersRepository } from '../repositories/users-repository.ts';
import { currentUserId } from './authenticate.ts';

export function registerMeRoutes(app: FastifyInstance, users: UsersRepository): void {
  app.withTypeProvider<ZodTypeProvider>().get(
    '/api/v1/me',
    {
      schema: {
        tags: ['account'],
        security: [{ session: [] }, { bearer: [] }],
        summary: 'The signed-in user',
        response: { 200: currentUserSchema, 401: problemSchema },
      },
    },
    async (request) => {
      const user = await users.findById(currentUserId(request));
      if (user === undefined) throw new UnauthenticatedError('Sign in to continue');
      return {
        id: currentUserId(request),
        name: user.name,
        email: user.email,
        image: user.image,
        country: user.country,
        timezone: user.timezone,
        plan: user.plan,
      };
    },
  );
}
