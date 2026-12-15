import { describe, expect, it } from 'vitest';

import { createMailpitSender } from './mailpit.ts';
import { createResendSender } from './resend.ts';
import { parseAddress, PermanentEmailError, TemporaryEmailError } from './sender.ts';

interface Sent {
  readonly url: string;
  readonly headers: Record<string, string>;
  readonly body: unknown;
}

function fakeFetch(status = 200) {
  const sent: Sent[] = [];
  const fetchFn = (url: string, init: RequestInit) => {
    sent.push({
      url,
      headers: init.headers as Record<string, string>,
      body: JSON.parse(init.body as string) as unknown,
    });
    return Promise.resolve(new Response('{}', { status }));
  };
  return { sent, fetchFn };
}

const message = {
  to: 'asha@example.com',
  subject: 'Follow up',
  text: 'Hello',
  html: '<p>Hello</p>',
};

describe('Resend sender', () => {
  it('posts the message with the key and the idempotency key', async () => {
    const { sent, fetchFn } = fakeFetch();
    const sender = createResendSender({
      apiKey: 'test-key',
      from: 'TrackFill <reminders@example.com>',
      fetch: fetchFn,
    });
    await sender.send(message, 'reminder-1');
    expect(sent).toEqual([
      {
        url: 'https://api.resend.com/emails',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer test-key',
          'idempotency-key': 'reminder-1',
        },
        body: {
          from: 'TrackFill <reminders@example.com>',
          to: ['asha@example.com'],
          subject: 'Follow up',
          text: 'Hello',
          html: '<p>Hello</p>',
        },
      },
    ]);
  });

  it.each([
    [422, PermanentEmailError],
    [400, PermanentEmailError],
    [429, TemporaryEmailError],
    [500, TemporaryEmailError],
    [503, TemporaryEmailError],
  ])('treats HTTP %i as %O', async (status, kind) => {
    const { fetchFn } = fakeFetch(status);
    const sender = createResendSender({ apiKey: 'k', from: 'a@example.com', fetch: fetchFn });
    await expect(sender.send(message, 'key')).rejects.toBeInstanceOf(kind);
  });

  it('treats a network error as temporary', async () => {
    const sender = createResendSender({
      apiKey: 'k',
      from: 'a@example.com',
      fetch: () => Promise.reject(new TypeError('fetch failed')),
    });
    await expect(sender.send(message, 'key')).rejects.toBeInstanceOf(TemporaryEmailError);
  });
});

describe('Mailpit sender', () => {
  it("posts to Mailpit's send API", async () => {
    const { sent, fetchFn } = fakeFetch();
    const sender = createMailpitSender({
      url: 'http://localhost:8025',
      from: 'TrackFill <reminders@trackfill.local>',
      fetch: fetchFn,
    });
    await sender.send(message, 'ignored');
    expect(sent[0]).toMatchObject({
      url: 'http://localhost:8025/api/v1/send',
      body: {
        From: { Email: 'reminders@trackfill.local', Name: 'TrackFill' },
        To: [{ Email: 'asha@example.com' }],
        Subject: 'Follow up',
      },
    });
  });
});

describe('parseAddress', () => {
  it('reads a name and address, or a bare address', () => {
    expect(parseAddress('TrackFill <a@example.com>')).toEqual({
      name: 'TrackFill',
      email: 'a@example.com',
    });
    expect(parseAddress('a@example.com')).toEqual({ name: '', email: 'a@example.com' });
  });
});
