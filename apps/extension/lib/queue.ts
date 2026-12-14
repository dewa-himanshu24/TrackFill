import type { CreateJobInput, CreateJobResult } from '@trackfill/shared';

import type { ExtensionApi } from './api.ts';
import { ApiError, NotConnectedError, OfflineError } from './errors.ts';
import type { QueuedSave, Store } from './storage.ts';

export type SaveOutcome =
  { readonly status: 'saved'; readonly result: CreateJobResult } | { readonly status: 'queued' };

/**
 * Saves a job, or queues it in `chrome.storage` when TrackFill can't be reached (PROMPT.md §3.3).
 * The id doubles as the Idempotency-Key, so a save that reached the server before the connection
 * dropped is not created twice when the queue is sent.
 */
export async function saveOrQueue(
  api: Pick<ExtensionApi, 'createJob'>,
  queue: Store<QueuedSave[]>,
  input: CreateJobInput,
  options: { readonly id?: string; readonly now?: Date } = {},
): Promise<SaveOutcome> {
  const id = options.id ?? crypto.randomUUID();
  try {
    return { status: 'saved', result: await api.createJob(input, id) };
  } catch (error) {
    if (!(error instanceof OfflineError)) throw error;
    const item: QueuedSave = {
      id,
      input,
      queuedAt: (options.now ?? new Date()).toISOString(),
      attempts: 0,
    };
    await queue.setValue([...(await queue.getValue()), item]);
    return { status: 'queued' };
  }
}

export interface FlushResult {
  readonly sent: number;
  /** Saves the server refused for good (invalid data); they are dropped. */
  readonly rejected: number;
  readonly remaining: number;
}

/** Sends queued saves in order. Stops at the first one that still can't get through. */
export async function flushQueue(
  api: Pick<ExtensionApi, 'createJob'>,
  queue: Store<QueuedSave[]>,
): Promise<FlushResult> {
  let sent = 0;
  let rejected = 0;
  for (const item of await queue.getValue()) {
    try {
      await api.createJob(item.input, item.id);
      sent += 1;
    } catch (error) {
      if (error instanceof ApiError) {
        rejected += 1;
      } else {
        const retry = error instanceof OfflineError || error instanceof NotConnectedError;
        if (!retry) throw error;
        await markAttempt(queue, item.id);
        break;
      }
    }
    await remove(queue, item.id);
  }
  return { sent, rejected, remaining: (await queue.getValue()).length };
}

// Read-modify-write per item, so a save queued while the flush runs isn't lost.
async function remove(queue: Store<QueuedSave[]>, id: string): Promise<void> {
  await queue.setValue((await queue.getValue()).filter((item) => item.id !== id));
}

async function markAttempt(queue: Store<QueuedSave[]>, id: string): Promise<void> {
  await queue.setValue(
    (await queue.getValue()).map((item) =>
      item.id === id ? { ...item, attempts: item.attempts + 1 } : item,
    ),
  );
}
