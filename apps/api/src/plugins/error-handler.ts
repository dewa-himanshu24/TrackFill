import { PROBLEM_TYPES, type Problem } from '@trackfill/shared';
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
} from 'fastify-type-provider-zod';

import { AppError } from '../errors.ts';

const PROBLEM_CONTENT_TYPE = 'application/problem+json';

function send(reply: FastifyReply, request: FastifyRequest, problem: Omit<Problem, 'requestId'>) {
  return reply
    .status(problem.status)
    .type(PROBLEM_CONTENT_TYPE)
    .send({ ...problem, requestId: request.id });
}

/** Maps every error to an RFC 9457 problem response. Stack traces never reach clients. */
export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (hasZodFastifySchemaValidationErrors(error)) {
      return send(reply, request, {
        type: PROBLEM_TYPES.validation,
        title: 'Invalid request',
        status: 400,
        errors: error.validation.map((issue) => ({
          path: `${error.validationContext ?? 'request'}${issue.instancePath.replaceAll('/', '.')}`,
          message: issue.message ?? 'Invalid value',
        })),
      });
    }

    if (error instanceof AppError) {
      return send(reply, request, {
        type: error.type,
        title: error.title,
        status: error.status,
        detail: error.message,
        ...(error.fieldErrors === undefined ? {} : { errors: [...error.fieldErrors] }),
      });
    }

    if (error.statusCode === 429) {
      return send(reply, request, {
        type: PROBLEM_TYPES.rateLimited,
        title: 'Too many requests',
        status: 429,
        detail: 'Slow down and try again shortly.',
      });
    }

    const status = error.statusCode ?? 500;
    if (status < 500 && !isResponseSerializationError(error)) {
      // Fastify's own 4xx errors (bad JSON, wrong content type, body too large) are safe to show.
      return send(reply, request, {
        type: PROBLEM_TYPES.validation,
        title: 'Invalid request',
        status,
        detail: error.message,
      });
    }

    request.log.error({ err: error }, 'unhandled error');
    return send(reply, request, {
      type: PROBLEM_TYPES.internal,
      title: 'Something went wrong',
      status: 500,
    });
  });

  app.setNotFoundHandler((request, reply) =>
    send(reply, request, {
      type: PROBLEM_TYPES.notFound,
      title: 'Not found',
      status: 404,
      detail: `No route for ${request.method} ${request.url.split('?')[0] ?? ''}`,
    }),
  );
}
