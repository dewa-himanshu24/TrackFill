import { EnvValidationError } from '@trackfill/shared';
import { describe, expect, it } from 'vitest';

import { loadWorkerEnv } from './env.ts';

const base = {
  REDIS_URL: 'redis://localhost:6379',
  DATABASE_URL: 'postgres://trackfill:trackfill@localhost:54320/trackfill',
};

describe('loadWorkerEnv', () => {
  it('defaults to Mailpit with email on', () => {
    expect(loadWorkerEnv(base)).toMatchObject({
      LOG_LEVEL: 'info',
      EMAIL_DRIVER: 'mailpit',
      EMAIL_ENABLED: true,
      MAILPIT_URL: 'http://localhost:8025',
    });
  });

  it('fails fast without REDIS_URL or DATABASE_URL', () => {
    expect(() => loadWorkerEnv({ DATABASE_URL: base.DATABASE_URL })).toThrow(EnvValidationError);
    expect(() => loadWorkerEnv({ REDIS_URL: base.REDIS_URL })).toThrow(EnvValidationError);
  });

  it('needs a Resend key for the resend driver, and Resend in production', () => {
    expect(() => loadWorkerEnv({ ...base, EMAIL_DRIVER: 'resend' })).toThrow(EnvValidationError);
    expect(() => loadWorkerEnv({ ...base, NODE_ENV: 'production' })).toThrow(EnvValidationError);
    expect(
      loadWorkerEnv({ ...base, EMAIL_DRIVER: 'resend', RESEND_API_KEY: 're_test' }).EMAIL_DRIVER,
    ).toBe('resend');
  });

  it('reads the kill switch', () => {
    expect(loadWorkerEnv({ ...base, EMAIL_ENABLED: 'false' }).EMAIL_ENABLED).toBe(false);
  });
});
