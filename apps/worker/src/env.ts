import { logLevelSchema, nodeEnvSchema, parseEnv } from '@trackfill/shared';
import { z } from 'zod';

const workerEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema.default('development'),
  LOG_LEVEL: logLevelSchema.default('info'),
  REDIS_URL: z.url(),
});

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

/** Reads and validates the worker's configuration; throws at startup if anything is wrong. */
export function loadWorkerEnv(source: Readonly<Record<string, string | undefined>>): WorkerEnv {
  return parseEnv(workerEnvSchema, source);
}
