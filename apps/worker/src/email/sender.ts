/** Sending email behind one interface, so Resend can be replaced (ADR 0018). */

export interface EmailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

export interface EmailSender {
  /** Sends one message. The key makes a retried send deliver at most one email. */
  send(message: EmailMessage, idempotencyKey: string): Promise<void>;
}

/** A send that will fail again if retried (a rejected address, a bad request). */
export class PermanentEmailError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`email provider rejected the message (HTTP ${String(status)})`);
    this.name = 'PermanentEmailError';
    this.status = status;
  }
}

/** A send that may work later (provider down, rate limited, network error). */
export class TemporaryEmailError extends Error {
  readonly status: number | undefined;

  constructor(status: number | undefined, options?: ErrorOptions) {
    super(
      status === undefined
        ? 'email provider unreachable'
        : `email provider failed (HTTP ${String(status)})`,
      options,
    );
    this.name = 'TemporaryEmailError';
    this.status = status;
  }
}

export type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/** Posts JSON and turns failures into permanent or temporary email errors. */
export async function postJson(
  fetchFn: Fetch,
  url: string,
  body: unknown,
  headers: Readonly<Record<string, string>> = {},
): Promise<void> {
  let response: Response;
  try {
    response = await fetchFn(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new TemporaryEmailError(undefined, { cause: error });
  }
  await response.body?.cancel();
  if (response.ok) return;
  const retryable = response.status === 429 || response.status >= 500;
  throw retryable
    ? new TemporaryEmailError(response.status)
    : new PermanentEmailError(response.status);
}

/** Splits "Name <address>" into its parts. */
export function parseAddress(value: string): { name: string; email: string } {
  const match = /^\s*(.*?)\s*<([^>]+)>\s*$/u.exec(value);
  if (match === null) return { name: '', email: value.trim() };
  return { name: match[1] ?? '', email: match[2] ?? '' };
}
