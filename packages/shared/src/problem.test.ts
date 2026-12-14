import { describe, expect, it } from 'vitest';

import { PROBLEM_TYPES, problemSchema } from './problem.ts';

describe('problemSchema', () => {
  it('accepts a validation problem with field errors', () => {
    const problem = {
      type: PROBLEM_TYPES.validation,
      title: 'Invalid request',
      status: 400,
      requestId: 'abc',
      errors: [{ path: 'title', message: 'Required' }],
    };
    expect(problemSchema.parse(problem)).toEqual(problem);
  });

  it('rejects a non-integer status', () => {
    expect(problemSchema.safeParse({ type: 'x', title: 'y', status: 400.5 }).success).toBe(false);
  });
});
