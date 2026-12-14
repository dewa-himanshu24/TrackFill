import { describe, expect, it, vi } from 'vitest';

import { fakeJob, memoryStore } from '../testing/fakes.ts';
import { ApiError, NotConnectedError, OfflineError } from './errors.ts';
import { flushQueue, saveOrQueue } from './queue.ts';
import type { QueuedSave } from './storage.ts';

const input = { title: 'SRE', company: 'Acme', source: 'career-page', stage: 'saved' } as const;

describe('offline queue', () => {
  it('saves straight away when online', async () => {
    const queue = memoryStore<QueuedSave[]>([]);
    const createJob = vi.fn().mockResolvedValue({ job: fakeJob(), duplicate: false });
    const outcome = await saveOrQueue({ createJob }, queue, input, { id: 'id-1' });
    expect(outcome.status).toBe('saved');
    expect(createJob).toHaveBeenCalledWith(input, 'id-1');
    expect(queue.value).toEqual([]);
  });

  it('queues when offline and rethrows other errors', async () => {
    const queue = memoryStore<QueuedSave[]>([]);
    const offline = { createJob: vi.fn().mockRejectedValue(new OfflineError('down')) };
    const now = new Date('2026-12-14T10:00:00Z');
    expect(await saveOrQueue(offline, queue, input, { id: 'id-1', now })).toEqual({
      status: 'queued',
    });
    expect(queue.value).toEqual([{ id: 'id-1', input, queuedAt: now.toISOString(), attempts: 0 }]);

    const refused = { createJob: vi.fn().mockRejectedValue(new NotConnectedError('no')) };
    await expect(saveOrQueue(refused, queue, input)).rejects.toThrow(NotConnectedError);
    expect(queue.value).toHaveLength(1);
  });

  it('sends queued saves with their own idempotency keys and drops refused ones', async () => {
    const queue = memoryStore<QueuedSave[]>([
      { id: 'a', input, queuedAt: '', attempts: 0 },
      { id: 'b', input, queuedAt: '', attempts: 0 },
      { id: 'c', input, queuedAt: '', attempts: 0 },
    ]);
    const createJob = vi
      .fn()
      .mockResolvedValueOnce({ job: fakeJob(), duplicate: false })
      .mockRejectedValueOnce(new ApiError(400, undefined))
      .mockRejectedValueOnce(new OfflineError('down again'));
    expect(await flushQueue({ createJob }, queue)).toEqual({ sent: 1, rejected: 1, remaining: 1 });
    expect(createJob.mock.calls.map((call) => call[1] as string)).toEqual(['a', 'b', 'c']);
    expect(queue.value).toEqual([{ id: 'c', input, queuedAt: '', attempts: 1 }]);
  });

  it('rethrows unexpected errors while flushing', async () => {
    const queue = memoryStore<QueuedSave[]>([{ id: 'a', input, queuedAt: '', attempts: 0 }]);
    const createJob = vi.fn().mockRejectedValue(new Error('bug'));
    await expect(flushQueue({ createJob }, queue)).rejects.toThrow('bug');
  });
});
