import { EnvValidationError } from '@trackfill/shared';
import { describe, expect, it } from 'vitest';
import { loadWorkerEnv } from './env.ts';

describe('loadWorkerEnv', () => {
  it('accepts a valid environment', () => {
    expect(loadWorkerEnv({ REDIS_URL: 'redis://localhost:6379' }).LOG_LEVEL).toBe('info');
  });

  it('fails fast without REDIS_URL', () => {
    expect(() => loadWorkerEnv({})).toThrow(EnvValidationError);
  });
});
