import { PROBLEM_TYPES, type ProblemType } from '@trackfill/shared';

export interface FieldError {
  readonly path: string;
  readonly message: string;
}

/** Errors that map to an RFC 9457 problem response. Anything else becomes a 500. */
export abstract class AppError extends Error {
  abstract readonly status: number;
  abstract readonly type: ProblemType;
  abstract readonly title: string;
  readonly fieldErrors: readonly FieldError[] | undefined = undefined;
}

export class ValidationError extends AppError {
  override name = 'ValidationError';
  readonly status = 400;
  readonly type = PROBLEM_TYPES.validation;
  readonly title = 'Invalid request';
  override readonly fieldErrors: readonly FieldError[];

  constructor(fieldErrors: readonly FieldError[]) {
    super(fieldErrors.map((error) => `${error.path}: ${error.message}`).join('; '));
    this.fieldErrors = fieldErrors;
  }
}

export class UnauthenticatedError extends AppError {
  override name = 'UnauthenticatedError';
  readonly status = 401;
  readonly type = PROBLEM_TYPES.unauthenticated;
  readonly title = 'Sign in required';
}

export class ForbiddenError extends AppError {
  override name = 'ForbiddenError';
  readonly status = 403;
  readonly type = PROBLEM_TYPES.forbidden;
  readonly title = 'Forbidden';
}

export class NotFoundError extends AppError {
  override name = 'NotFoundError';
  readonly status = 404;
  readonly type = PROBLEM_TYPES.notFound;
  readonly title = 'Not found';
}

export class ConflictError extends AppError {
  override name = 'ConflictError';
  readonly status = 409;
  readonly type = PROBLEM_TYPES.conflict;
  readonly title = 'Conflict';
}
