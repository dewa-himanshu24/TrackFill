import { EnvValidationError } from '@trackfill/shared';
import { describe, expect, it } from 'vitest';
import { loadApiEnv } from './env.ts';

const valid = {
  WEB_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: 'postgres://trackfill:trackfill@localhost:5432/trackfill',
  REDIS_URL: 'redis://localhost:6379',
};

describe('loadApiEnv', () => {
  it('applies defaults for optional variables', () => {
    const env = loadApiEnv(valid);
    expect(env.API_PORT).toBe(3000);
    expect(env.NODE_ENV).toBe('development');
  });

  it('fails fast when a required variable is missing', () => {
    expect(() => loadApiEnv({ ...valid, DATABASE_URL: undefined })).toThrow(EnvValidationError);
  });
});
