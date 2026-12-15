import { type EmailSender, type Fetch, postJson } from './sender.ts';

const RESEND_URL = 'https://api.resend.com/emails';

/** Resend over HTTP (ADR 0018); its Idempotency-Key header makes retries safe for 24 hours. */
export function createResendSender(options: {
  readonly apiKey: string;
  readonly from: string;
  readonly fetch: Fetch;
}): EmailSender {
  return {
    send: (message, idempotencyKey) =>
      postJson(
        options.fetch,
        RESEND_URL,
        {
          from: options.from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
        },
        { authorization: `Bearer ${options.apiKey}`, 'idempotency-key': idempotencyKey },
      ),
  };
}
