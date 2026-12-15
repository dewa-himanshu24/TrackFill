import { type EmailSender, type Fetch, parseAddress, postJson } from './sender.ts';

/**
 * Local development: Mailpit's send API (compose.yaml). Every email shows at http://localhost:8025.
 * Mailpit has no idempotency, which is fine locally; the worker's claim already sends once.
 */
export function createMailpitSender(options: {
  readonly url: string;
  readonly from: string;
  readonly fetch: Fetch;
}): EmailSender {
  const from = parseAddress(options.from);
  return {
    send: (message) =>
      postJson(options.fetch, `${options.url}/api/v1/send`, {
        From: { Email: from.email, Name: from.name },
        To: [{ Email: message.to }],
        Subject: message.subject,
        Text: message.text,
        HTML: message.html,
      }),
  };
}
