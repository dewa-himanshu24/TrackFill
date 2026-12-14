/**
 * In-process domain events (observer pattern, docs/architecture/patterns.md).
 *
 * Services publish after their transaction commits; subscribers run side effects such as
 * reminders (M4) and analytics (M7) without the service knowing about them. A failing subscriber
 * is logged and never fails the request that published the event.
 */
import type { JobId, JobStage, UserId } from '@trackfill/shared';
import type { FastifyBaseLogger } from 'fastify';

export interface JobStageChanged {
  readonly type: 'job.stageChanged';
  readonly userId: UserId;
  readonly jobId: JobId;
  readonly from: JobStage;
  readonly to: JobStage;
  readonly at: Date;
}

type DomainEvent = JobStageChanged;
type Handler<T extends DomainEvent['type']> = (
  event: Extract<DomainEvent, { type: T }>,
) => Promise<void> | void;

export interface EventBus {
  publish(event: DomainEvent): void;
  subscribe<T extends DomainEvent['type']>(type: T, handler: Handler<T>): () => void;
  /** Resolves when every handler started so far has finished; used by tests and shutdown. */
  settle(): Promise<void>;
}

export function createEventBus(logger: FastifyBaseLogger): EventBus {
  const handlers = new Map<
    DomainEvent['type'],
    Set<(event: DomainEvent) => Promise<void> | void>
  >();
  const running = new Set<Promise<void>>();

  return {
    publish(event) {
      for (const handler of handlers.get(event.type) ?? []) {
        const run = (async () => {
          try {
            await handler(event);
          } catch (error) {
            logger.error({ err: error, eventType: event.type }, 'domain event handler failed');
          }
        })();
        running.add(run);
        void run.finally(() => running.delete(run));
      }
    },
    subscribe(type, handler) {
      const set = handlers.get(type) ?? new Set();
      const wrapped = handler as (event: DomainEvent) => Promise<void> | void;
      set.add(wrapped);
      handlers.set(type, set);
      return () => set.delete(wrapped);
    },
    async settle() {
      await Promise.all(running);
    },
  };
}
