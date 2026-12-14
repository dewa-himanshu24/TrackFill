import { EnvValidationError } from '@trackfill/shared';
import { describe, expect, it } from 'vitest';

import { loadApiEnv, LOCAL_AUTH_SECRET } from './env.ts';

const valid = {
  WEB_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: 'postgres://trackfill:trackfill@localhost:54320/trackfill',
  REDIS_URL: 'redis://localhost:6379',
  BETTER_AUTH_SECRET: LOCAL_AUTH_SECRET,
};

describe('loadApiEnv', () => {
  it('applies defaults for optional variables', () => {
    const env = loadApiEnv(valid);
    expect(env.API_PORT).toBe(3000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.TEST_AUTH).toBe(false);
    expect(env.GOOGLE_CLIENT_ID).toBeUndefined();
  });

  it('fails fast when a required variable is missing', () => {
    expect(() => loadApiEnv({ ...valid, DATABASE_URL: undefined })).toThrow(EnvValidationError);
    expect(() => loadApiEnv({ ...valid, BETTER_AUTH_SECRET: 'short' })).toThrow(EnvValidationError);
  });

  it('allows TEST_AUTH only in the test environment', () => {
    expect(() => loadApiEnv({ ...valid, TEST_AUTH: 'true' })).toThrow(EnvValidationError);
    expect(loadApiEnv({ ...valid, TEST_AUTH: 'true', NODE_ENV: 'test' }).TEST_AUTH).toBe(true);
  });

  it('needs both Google values or neither', () => {
    expect(() => loadApiEnv({ ...valid, GOOGLE_CLIENT_ID: 'id' })).toThrow(EnvValidationError);
    expect(
      loadApiEnv({ ...valid, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' }).GOOGLE_CLIENT_ID,
    ).toBeUndefined();
    expect(
      loadApiEnv({ ...valid, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' })
        .GOOGLE_CLIENT_ID,
    ).toBe('id');
  });

  it('refuses the local placeholder secret in production', () => {
    expect(() => loadApiEnv({ ...valid, NODE_ENV: 'production' })).toThrow(EnvValidationError);
  });
});
