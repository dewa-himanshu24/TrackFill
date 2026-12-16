import {
  ApiError,
  isPlanLimit,
  NoConsentError,
  NotConnectedError,
  OfflineError,
} from './errors.ts';
import type { FailureReason } from './protocol.ts';

/** Maps an error to the reason shown to the user; unknown errors are rethrown. */
export function failureReason(error: unknown): FailureReason {
  if (error instanceof NotConnectedError) return 'not-connected';
  if (error instanceof NoConsentError) return 'no-consent';
  if (error instanceof OfflineError) return 'offline';
  if (isPlanLimit(error)) return 'plan-limit';
  if (error instanceof ApiError) return error.status === 400 ? 'invalid' : 'failed';
  throw error;
}
