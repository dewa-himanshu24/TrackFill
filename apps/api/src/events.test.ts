import { describe, expect, it, vi } from 'vitest';

import { createEventBus, type JobStageChanged } from './events.ts';
import { silentLogger, userId } from './testing/fakes.ts';
import { jobIdSchema } from '@trackfill/shared';

const event: JobStageChanged = {
  type: 'job.stageChanged',
  userId: userId(1),
  jobId: jobIdSchema.parse('0193f1a0-0000-7000-8000-000000000001'),
  from: 'saved',
  to: 'applied',
  at: new Date(),
};

describe('event bus', () => {
  it('delivers events to subscribers until they unsubscribe', async () => {
    const bus = createEventBus(silentLogger);
    const handler = vi.fn();
    const unsubscribe = bus.subscribe('job.stageChanged', handler);
    bus.publish(event);
    await bus.settle();
    unsubscribe();
    bus.publish(event);
    await bus.settle();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('keeps going when a subscriber fails', async () => {
    const bus = createEventBus(silentLogger);
    const after = vi.fn();
    bus.subscribe('job.stageChanged', () => {
      throw new Error('boom');
    });
    bus.subscribe('job.stageChanged', after);
    expect(() => {
      bus.publish(event);
    }).not.toThrow();
    await bus.settle();
    expect(after).toHaveBeenCalledOnce();
  });
});
