import {
  PROFILE_LIMITS,
  problemSchema,
  profileInputSchema,
  profileSchema,
  resumeLinkSchema,
} from '@trackfill/shared';
import type {
  FastifyBaseLogger,
  FastifyInstance,
  FastifyReply,
  RawReplyDefaultExpression,
  RawRequestDefaultExpression,
  RawServerDefault,
} from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { ProfileService } from '../services/profile-service.ts';
import { attachmentHeader } from '../storage/object-storage.ts';
import { currentUserId } from './authenticate.ts';

type Routes = FastifyInstance<
  RawServerDefault,
  RawRequestDefaultExpression,
  RawReplyDefaultExpression,
  FastifyBaseLogger,
  ZodTypeProvider
>;

const tags = ['profile'];
const security = [{ session: [] }, { bearer: [] }];
const errors = { 400: problemSchema, 401: problemSchema, 404: problemSchema, 413: problemSchema };

/** Profile responses hold personal and salary data: never cache them anywhere. */
function noStore(reply: FastifyReply): void {
  reply.header('cache-control', 'no-store');
}

/** The original file name, sent URI-encoded so any characters survive a header. */
function decodedFileName(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
}

function getRoute(routes: Routes, profile: ProfileService): void {
  routes.get(
    '/api/v1/profile',
    {
      schema: {
        tags,
        security,
        summary: 'The autofill profile, decrypted for its owner',
        response: { 200: profileSchema, ...errors },
      },
    },
    async (request, reply) => {
      noStore(reply);
      return profile.get(currentUserId(request));
    },
  );
}

function saveRoute(routes: Routes, profile: ProfileService): void {
  routes.put(
    '/api/v1/profile',
    {
      schema: {
        tags,
        security,
        summary: 'Replace the profile; also sets the account country',
        body: profileInputSchema,
        response: { 200: profileSchema, ...errors },
      },
    },
    async (request, reply) => {
      noStore(reply);
      return profile.save(currentUserId(request), request.body);
    },
  );
}

function uploadRoute(routes: Routes, profile: ProfileService): void {
  routes.put(
    '/api/v1/profile/resume',
    {
      bodyLimit: PROFILE_LIMITS.resumeBytes,
      schema: {
        tags,
        security,
        summary: 'Upload or replace the résumé (raw application/pdf body, at most 5 MB)',
        headers: z.object({
          'content-type': z.literal('application/pdf'),
          'x-file-name': z.string().max(1000).optional().describe('URI-encoded original file name'),
        }),
        response: { 200: profileSchema, ...errors },
      },
    },
    async (request, reply) => {
      noStore(reply);
      return profile.uploadResume(currentUserId(request), {
        fileName: decodedFileName(request.headers['x-file-name']),
        bytes: request.body as Buffer,
      });
    },
  );
}

function linkRoute(routes: Routes, profile: ProfileService): void {
  routes.get(
    '/api/v1/profile/resume',
    {
      schema: {
        tags,
        security,
        summary: 'A download link for the résumé, valid for 5 minutes',
        response: { 200: resumeLinkSchema, ...errors },
      },
    },
    async (request, reply) => {
      noStore(reply);
      return profile.resumeLink(currentUserId(request));
    },
  );
}

function fileRoute(routes: Routes, profile: ProfileService): void {
  routes.get(
    '/api/v1/profile/resume/file',
    {
      schema: {
        tags,
        security,
        summary: 'The résumé PDF itself (for the extension, which cannot reach storage)',
        response: { 200: z.any().describe('application/pdf'), ...errors },
      },
    },
    async (request, reply) => {
      const file = await profile.resumeFile(currentUserId(request));
      noStore(reply);
      return reply
        .type('application/pdf')
        .header('content-disposition', attachmentHeader(file.fileName))
        .serializer((payload) => payload as string)
        .send(Buffer.from(file.bytes));
    },
  );
}

function deleteRoute(routes: Routes, profile: ProfileService): void {
  routes.delete(
    '/api/v1/profile/resume',
    {
      schema: {
        tags,
        security,
        summary: 'Delete the résumé',
        response: { 204: z.null(), ...errors },
      },
    },
    async (request, reply) => {
      await profile.removeResume(currentUserId(request));
      return reply.status(204).send(null);
    },
  );
}

export function registerProfileRoutes(app: FastifyInstance, profile: ProfileService): void {
  // Résumé uploads are raw PDF bytes (ADR 0015); the parser is scoped to these routes' plugin.
  app.addContentTypeParser(
    'application/pdf',
    { parseAs: 'buffer', bodyLimit: PROFILE_LIMITS.resumeBytes },
    (_request, body, done) => {
      done(null, body);
    },
  );
  const routes = app.withTypeProvider<ZodTypeProvider>();
  for (const route of [getRoute, saveRoute, uploadRoute, linkRoute, fileRoute, deleteRoute]) {
    route(routes, profile);
  }
}
