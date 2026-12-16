import { PROBLEM_TYPES } from '@trackfill/shared';
import { describe, expect, it } from 'vitest';

import { ApiError, NoConsentError, NotConnectedError, OfflineError } from './errors.ts';
import { failureReason } from './failure.ts';

describe('failureReason', () => {
  it('names each failure the user can act on', () => {
    expect(failureReason(new NotConnectedError('x'))).toBe('not-connected');
    expect(failureReason(new NoConsentError('x'))).toBe('no-consent');
    expect(failureReason(new OfflineError('x'))).toBe('offline');
    expect(failureReason(new ApiError(400, undefined))).toBe('invalid');
    expect(
      failureReason(
        new ApiError(403, {
          type: PROBLEM_TYPES.planLimit,
          title: 'Free plan limit reached',
          status: 403,
        }),
      ),
    ).toBe('plan-limit');
    expect(failureReason(new ApiError(404, undefined))).toBe('failed');
  });

  it('rethrows errors it does not know', () => {
    expect(() => failureReason(new Error('boom'))).toThrow('boom');
  });
});
