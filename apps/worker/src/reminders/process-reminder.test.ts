import { describe, expect, it } from 'vitest';

import { type EmailMessage, PermanentEmailError, TemporaryEmailError } from '../email/sender.ts';
import { createLogger } from '../logger.ts';
import { fakeStore, reminderRow } from './fake-store.ts';
import { processReminder, type ProcessDependencies } from './process-reminder.ts';

const DUE = new Date('2026-12-20T03:30:00.000Z');
const row = reminderRow();

function setup(options: { emailEnabled?: boolean; failWith?: Error } = {}) {
  const store = fakeStore([row]);
  store.contexts.set(row.userId, {
    email: 'asha@example.com',
    name: 'Asha Rao',
    reminderEmails: true,
    jobTitle: 'Backend Engineer',
    company: 'Acme',
  });
  const sent: { message: EmailMessage; key: string }[] = [];
  let ids = 0;
  const deps: ProcessDependencies = {
    store,
    email: {
      send(message, key) {
        if (options.failWith !== undefined) return Promise.reject(options.failWith);
        sent.push({ message, key });
        return Promise.resolve();
      },
    },
    emailEnabled: options.emailEnabled ?? true,
    webOrigin: 'http://localhost:5173',
    clock: { now: () => DUE },
    generateId: () => `event-${String((ids += 1))}`,
    logger: createLogger({ level: 'silent' }),
  };
  return { deps, store, sent };
}

describe('processReminder', () => {
  it('emails the reminder once, with the reminder id as the idempotency key', async () => {
    const { deps, store, sent } = setup();
    expect(await processReminder(deps, row.id, false)).toBe('sent');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.key).toBe(`reminder-${row.id}`);
    expect(sent[0]?.message.subject).toBe('Follow up: Backend Engineer at Acme');
    expect(sent[0]?.message.text).toContain('http://localhost:5173/board?job=');
    expect(store.rows.get(row.id)).toMatchObject({ status: 'sent', sentAt: DUE, emailSentAt: DUE });
    expect(store.events).toEqual([{ reminderId: row.id, emailed: true }]);
  });

  it('does nothing the second time, however often the job runs', async () => {
    const { deps, sent } = setup();
    await processReminder(deps, row.id, false);
    expect(await processReminder(deps, row.id, false)).toBe('skipped');
    expect(sent).toHaveLength(1);
  });

  it('skips a cancelled reminder and one that is not due yet', async () => {
    const { deps, store, sent } = setup();
    store.rows.set(row.id, { ...row, status: 'cancelled' });
    expect(await processReminder(deps, row.id, false)).toBe('skipped');
    store.rows.set(row.id, { ...row, dueAt: new Date(DUE.getTime() + 60_000) });
    expect(await processReminder(deps, row.id, false)).toBe('skipped');
    expect(sent).toEqual([]);
  });

  it.each([
    ['the kill switch is on', { emailEnabled: false }, () => undefined],
    [
      'the user turned emails off',
      {},
      (store: ReturnType<typeof fakeStore>) => {
        const context = store.contexts.get(row.userId);
        if (context !== undefined)
          store.contexts.set(row.userId, { ...context, reminderEmails: false });
      },
    ],
    [
      'the daily quota is used up',
      {},
      (store: ReturnType<typeof fakeStore>) => {
        store.sentToday = 20;
      },
    ],
    [
      'the user was deleted',
      {},
      (store: ReturnType<typeof fakeStore>) => {
        store.contexts.clear();
      },
    ],
  ])('fires without an email when %s', async (_case, options, arrange) => {
    const { deps, store, sent } = setup(options);
    arrange(store);
    expect(await processReminder(deps, row.id, false)).toBe('sent-without-email');
    expect(sent).toEqual([]);
    expect(store.rows.get(row.id)).toMatchObject({ status: 'sent', emailSentAt: null });
    expect(store.events).toEqual([{ reminderId: row.id, emailed: false }]);
  });

  it('fires without an email when the provider rejects the message', async () => {
    const { deps, store } = setup({ failWith: new PermanentEmailError(422) });
    expect(await processReminder(deps, row.id, false)).toBe('sent-without-email');
    expect(store.rows.get(row.id)?.status).toBe('sent');
  });

  it('releases the reminder for a retry when the provider is down', async () => {
    const { deps, store } = setup({ failWith: new TemporaryEmailError(503) });
    await expect(processReminder(deps, row.id, false)).rejects.toBeInstanceOf(TemporaryEmailError);
    expect(store.rows.get(row.id)?.status).toBe('pending');
  });

  it('gives up on email after the last attempt, but still fires', async () => {
    const { deps, store } = setup({ failWith: new TemporaryEmailError(503) });
    expect(await processReminder(deps, row.id, true)).toBe('sent-without-email');
    expect(store.rows.get(row.id)?.status).toBe('sent');
  });

  it('marks the reminder failed when something else breaks on the last attempt', async () => {
    const { deps, store } = setup();
    store.markSent = () => Promise.reject(new Error('database unreachable'));
    await expect(processReminder(deps, row.id, false)).rejects.toThrow('database unreachable');
    expect(store.rows.get(row.id)?.status).toBe('pending');
    await expect(processReminder(deps, row.id, true)).rejects.toThrow('database unreachable');
    expect(store.rows.get(row.id)?.status).toBe('failed');
  });
});
