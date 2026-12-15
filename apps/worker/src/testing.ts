/** A handler over in-memory parts, for unit tests. */
import { createJobHandler } from './handler.ts';
import { createLogger } from './logger.ts';
import { fakeStore, reminderRow } from './reminders/fake-store.ts';

export function createHandlerForTest() {
  const row = reminderRow();
  const store = fakeStore([row]);
  const logger = createLogger({ level: 'silent' });
  const clock = { now: () => new Date('2026-12-20T03:30:00.000Z') };
  const handle = createJobHandler({
    process: {
      store,
      email: { send: () => Promise.resolve() },
      emailEnabled: true,
      webOrigin: 'http://localhost:5173',
      clock,
      generateId: () => 'event-1',
      logger,
    },
    sweep: { store, queue: { add: () => Promise.resolve() }, clock, logger },
  });
  return { handle, store };
}
