import {
  createJobInputSchema,
  createJobResultSchema,
  jobEventListSchema,
  jobIdSchema,
  jobLookupQuerySchema,
  jobLookupResultSchema,
  jobPageSchema,
  jobSchema,
  listJobsQuerySchema,
  moveJobInputSchema,
  problemSchema,
  updateJobInputSchema,
} from '@trackfill/shared';
import type {
  FastifyBaseLogger,
  FastifyInstance,
  RawReplyDefaultExpression,
  RawRequestDefaultExpression,
  RawServerDefault,
} from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { JobsService } from '../services/jobs-service.ts';
import { currentUserId } from './authenticate.ts';

const params = z.object({ id: jobIdSchema });
const errors = {
  400: problemSchema,
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
};
const tags = ['jobs'];
const security = [{ session: [] }, { bearer: [] }];

type Routes = FastifyInstance<
  RawServerDefault,
  RawRequestDefaultExpression,
  RawReplyDefaultExpression,
  FastifyBaseLogger,
  ZodTypeProvider
>;

function listRoute(routes: Routes, jobs: JobsService): void {
  routes.get(
    '/api/v1/jobs',
    {
      schema: {
        tags,
        security,
        summary: 'List jobs with filters, search, sort and cursor pagination',
        querystring: listJobsQuerySchema,
        response: { 200: jobPageSchema, ...errors },
      },
    },
    (request) => jobs.list(currentUserId(request), request.query),
  );
}

function createRoute(routes: Routes, jobs: JobsService): void {
  routes.post(
    '/api/v1/jobs',
    {
      schema: {
        tags,
        security,
        summary: 'Save a job; returns the existing job when the URL was already saved',
        headers: z.object({ 'idempotency-key': z.string().min(8).max(200).optional() }),
        body: createJobInputSchema,
        response: { 200: createJobResultSchema, 201: createJobResultSchema, ...errors },
      },
    },
    async (request, reply) => {
      const outcome = await jobs.create(
        currentUserId(request),
        request.body,
        request.headers['idempotency-key'],
      );
      return reply.status(outcome.duplicate ? 200 : 201).send(outcome);
    },
  );
}

function lookupRoute(routes: Routes, jobs: JobsService): void {
  routes.get(
    '/api/v1/jobs/lookup',
    {
      schema: {
        tags,
        security,
        summary: 'Find a saved job with this URL, or at this company with a very similar title',
        querystring: jobLookupQuerySchema,
        response: { 200: jobLookupResultSchema, ...errors },
      },
    },
    (request) => jobs.lookup(currentUserId(request), request.query),
  );
}

function itemRoutes(routes: Routes, jobs: JobsService): void {
  routes.get(
    '/api/v1/jobs/:id',
    { schema: { tags, security, params, response: { 200: jobSchema, ...errors } } },
    (request) => jobs.get(currentUserId(request), request.params.id),
  );

  routes.patch(
    '/api/v1/jobs/:id',
    {
      schema: {
        tags,
        security,
        summary: "Edit a job's details",
        params,
        body: updateJobInputSchema,
        response: { 200: jobSchema, ...errors },
      },
    },
    (request) => jobs.update(currentUserId(request), request.params.id, request.body),
  );

  routes.delete(
    '/api/v1/jobs/:id',
    { schema: { tags, security, params, response: { 204: z.null(), ...errors } } },
    async (request, reply) => {
      await jobs.remove(currentUserId(request), request.params.id);
      return reply.status(204).send(null);
    },
  );
}

function boardRoutes(routes: Routes, jobs: JobsService): void {
  routes.post(
    '/api/v1/jobs/:id/move',
    {
      schema: {
        tags,
        security,
        summary: 'Move a job to a stage and position on the board',
        params,
        body: moveJobInputSchema,
        response: { 200: jobSchema, ...errors },
      },
    },
    (request) => jobs.move(currentUserId(request), request.params.id, request.body),
  );

  routes.get(
    '/api/v1/jobs/:id/events',
    {
      schema: {
        tags,
        security,
        summary: "A job's timeline, newest first",
        params,
        response: { 200: jobEventListSchema, ...errors },
      },
    },
    async (request) => ({ items: await jobs.timeline(currentUserId(request), request.params.id) }),
  );
}

/** Job routes under /api/v1/jobs. Registered inside the authenticated scope. */
export function registerJobRoutes(app: FastifyInstance, jobs: JobsService): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  listRoute(routes, jobs);
  createRoute(routes, jobs);
  lookupRoute(routes, jobs);
  itemRoutes(routes, jobs);
  boardRoutes(routes, jobs);
}
