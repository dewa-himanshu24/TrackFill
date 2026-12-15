import { REMINDER_JOBS } from '@trackfill/shared';
import { describe, expect, it } from 'vitest';

import { createHandlerForTest } from './testing.ts';

describe('job handler', () => {
  it('sends a reminder job and tells the processor when it is the last attempt', async () => {
    const { handle, store } = createHandlerForTest();
    const id = [...store.rows.keys()][0] ?? '';
    store.markSent = () => Promise.reject(new Error('database unreachable'));
    const job = (attemptsMade: number) => ({
      name: REMINDER_JOBS.send,
      data: { reminderId: id },
      attemptsMade,
      opts: { attempts: 6 },
    });
    await expect(handle(job(0))).rejects.toThrow('database unreachable');
    expect(store.rows.get(id)?.status).toBe('pending');
    await expect(handle(job(5))).rejects.toThrow('database unreachable');
    expect(store.rows.get(id)?.status).toBe('failed');
  });

  it('runs the sweep', async () => {
    const { handle } = createHandlerForTest();
    await expect(
      handle({ name: REMINDER_JOBS.sweep, data: {}, attemptsMade: 0, opts: {} }),
    ).resolves.toEqual({ released: 0, queued: 1 });
  });

  it('rejects unknown jobs and bad data', async () => {
    const { handle } = createHandlerForTest();
    await expect(handle({ name: 'other', data: {}, attemptsMade: 0, opts: {} })).rejects.toThrow(
      'unknown job',
    );
    await expect(
      handle({ name: REMINDER_JOBS.send, data: { reminderId: 'x' }, attemptsMade: 0, opts: {} }),
    ).rejects.toThrow();
  });
});
