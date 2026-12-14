import { type CreateJobInput, type ExtensionTokens } from '@trackfill/shared';
import { storage } from 'wxt/utils/storage';

/**
 * Everything the extension remembers lives in `chrome.storage.local` (PROMPT.md §5.4): the service
 * worker keeps no state of its own.
 */

/** Bump when the consent text changes in a way the user must accept again. */
export const CONSENT_VERSION = 1;

export interface Consent {
  readonly version: number;
  readonly acceptedAt: string;
}

export interface QueuedSave {
  /** Also the Idempotency-Key, so a retried save never creates two jobs. */
  readonly id: string;
  readonly input: CreateJobInput;
  readonly queuedAt: string;
  readonly attempts: number;
}

export const consentItem = storage.defineItem<Consent | null>('local:consent', { fallback: null });
export const tokensItem = storage.defineItem<ExtensionTokens | null>('local:tokens', {
  fallback: null,
});
export const queueItem = storage.defineItem<QueuedSave[]>('local:queue', { fallback: [] });

export async function hasConsent(): Promise<boolean> {
  const consent = await consentItem.getValue();
  return consent !== null && consent.version >= CONSENT_VERSION;
}

/** A value that can be read and replaced; storage items in the extension, plain objects in tests. */
export interface Store<T> {
  getValue(): Promise<T>;
  setValue(value: T): Promise<void>;
}
