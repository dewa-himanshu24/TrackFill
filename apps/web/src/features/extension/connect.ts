import { type ConnectReply, connectReplySchema } from '@trackfill/shared';

/** The part of `chrome.runtime` a web page sees when an extension lists it in `externally_connectable`. */
export interface ExternalRuntime {
  sendMessage(extensionId: string, message: unknown): Promise<unknown>;
}

interface WithChrome {
  chrome?: { runtime?: { sendMessage?: unknown } };
}

/** `chrome.runtime` if some extension lets this page message it, else undefined. */
export function externalRuntime(scope: object = globalThis): ExternalRuntime | undefined {
  const runtime = (scope as WithChrome).chrome?.runtime;
  return typeof runtime?.sendMessage === 'function' ? (runtime as ExternalRuntime) : undefined;
}

export type ConnectOutcome =
  ConnectReply | { readonly ok: false; readonly reason: 'not-installed' };

/**
 * Hands a one-time code to the first allowed extension that answers (ADR 0011). An id that isn't
 * installed rejects, so the next one is tried.
 */
export async function sendConnectCode(
  runtime: ExternalRuntime | undefined,
  extensionIds: readonly string[],
  code: string,
): Promise<ConnectOutcome> {
  if (runtime === undefined) return { ok: false, reason: 'not-installed' };
  for (const id of extensionIds) {
    let reply: unknown;
    try {
      reply = await runtime.sendMessage(id, { type: 'trackfill/connect', code });
    } catch {
      continue;
    }
    const parsed = connectReplySchema.safeParse(reply);
    return parsed.success ? parsed.data : { ok: false, reason: 'invalid' };
  }
  return { ok: false, reason: 'not-installed' };
}
