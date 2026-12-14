import { loadWorkerEnv } from './env.ts';
import { createLogger } from './logger.ts';

// Queues and processors arrive in M4 (reminders). Until then the worker only
// proves it boots with valid config and shuts down cleanly.
const env = loadWorkerEnv(process.env);
const logger = createLogger({ level: env.LOG_LEVEL });

const keepAlive = setInterval(() => undefined, 60_000);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, (received) => {
    logger.info({ signal: received }, 'shutting down');
    clearInterval(keepAlive);
  });
}

logger.info('worker ready');
