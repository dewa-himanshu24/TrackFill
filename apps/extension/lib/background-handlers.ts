import { type ConnectReply, connectMessageSchema, type CreateJobInput } from '@trackfill/shared';

import type { ExtensionApi } from './api.ts';
import { NoConsentError, OfflineError } from './errors.ts';
import { failureReason } from './failure.ts';
import { toCreateJobInput } from './job-input.ts';
import type { ExtensionRequest, MarkAppliedReply, PageSaveReply } from './protocol.ts';
import { flushQueue, saveOrQueue } from './queue.ts';
import type { QueuedSave, Store } from './storage.ts';
import type { TokenManager } from './tokens.ts';

interface BackgroundDependencies {
  readonly tokens: TokenManager;
  readonly api: ExtensionApi;
  readonly queue: Store<QueuedSave[]>;
  readonly webOrigin: string;
}

type Deps = BackgroundDependencies;

async function duplicateOf(deps: Deps, input: CreateJobInput, force: boolean) {
  try {
    const { match } = await deps.api.lookup({
      url: input.url ?? undefined,
      company: input.company,
      title: input.title,
    });
    if (match?.kind === 'url') return { kind: 'exact', job: match.job } as const;
    if (match?.kind === 'similar' && !force) return { kind: 'similar', job: match.job } as const;
    return undefined;
  } catch (error) {
    // Offline: skip the check; the queued save still can't create a URL duplicate on the server.
    if (error instanceof OfflineError) return undefined;
    throw error;
  }
}

async function saveFromPage(
  deps: Deps,
  request: Extract<ExtensionRequest, { type: 'save-from-page' }>,
): Promise<PageSaveReply> {
  const input = toCreateJobInput(request.fields, request.source, request.stage);
  if (input === undefined) return { kind: 'error', reason: 'invalid' };
  try {
    const duplicate = await duplicateOf(deps, input, request.force);
    if (duplicate !== undefined) return duplicate;
    const outcome = await saveOrQueue(deps.api, deps.queue, input);
    if (outcome.status === 'queued') return { kind: 'queued' };
    return { kind: outcome.result.duplicate ? 'exact' : 'saved', job: outcome.result.job };
  } catch (error) {
    return { kind: 'error', reason: failureReason(error) };
  }
}

async function markApplied(deps: Deps, jobId: string): Promise<MarkAppliedReply> {
  try {
    return { kind: 'applied', job: await deps.api.markApplied(jobId) };
  } catch (error) {
    return { kind: 'error', reason: failureReason(error) };
  }
}

/** The background service worker's logic, free of `chrome.*` so it can be tested directly. */
export function createBackgroundHandlers(deps: Deps) {
  return {
    async handle(request: ExtensionRequest): Promise<unknown> {
      switch (request.type) {
        case 'access-token':
          try {
            return { kind: 'token', token: await deps.tokens.accessToken(request.force) };
          } catch (error) {
            return { kind: 'error', reason: failureReason(error) };
          }
        case 'flush-queue':
          try {
            return {
              kind: 'flushed',
              remaining: (await flushQueue(deps.api, deps.queue)).remaining,
            };
          } catch (error) {
            return { kind: 'error', reason: failureReason(error) };
          }
        case 'disconnect':
          await deps.tokens.disconnect();
          return { kind: 'disconnected' };
        case 'save-from-page':
          return saveFromPage(deps, request);
        case 'mark-applied':
          return markApplied(deps, request.jobId);
      }
    },

    /** A connect code from the web app (`externally_connectable`), accepted only from its origin. */
    async handleExternal(
      message: unknown,
      senderOrigin: string | undefined,
    ): Promise<ConnectReply> {
      const parsed = connectMessageSchema.safeParse(message);
      if (senderOrigin !== deps.webOrigin || !parsed.success)
        return { ok: false, reason: 'invalid' };
      try {
        await deps.tokens.connect(parsed.data.code);
        // Best effort: whatever fails to send stays queued for the next alarm or "Sync now".
        void flushQueue(deps.api, deps.queue).catch(() => undefined);
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          reason: error instanceof NoConsentError ? 'no-consent' : 'exchange-failed',
        };
      }
    },
  };
}
