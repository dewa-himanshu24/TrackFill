import { EnvValidationError } from '@trackfill/shared';
import { describe, expect, it } from 'vitest';

import { randomBytes } from 'node:crypto';

import { loadApiEnv, LOCAL_AUTH_SECRET, LOCAL_PROFILE_KEYS, LOCAL_STORAGE } from './env.ts';

const valid = {
  WEB_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: 'postgres://trackfill:trackfill@localhost:54320/trackfill',
  REDIS_URL: 'redis://localhost:6379',
  BETTER_AUTH_SECRET: LOCAL_AUTH_SECRET,
};

/** Placeholders shaped like Razorpay settings; not real keys. */
const razorpay = {
  BILLING_DRIVER: 'razorpay',
  RAZORPAY_KEY_ID: 'rzp_test_example',
  RAZORPAY_KEY_SECRET: 'example-secret',
  RAZORPAY_WEBHOOK_SECRET: 'example-webhook-secret',
  RAZORPAY_PLAN_MONTHLY: 'plan_monthly',
  RAZORPAY_PLAN_YEARLY: 'plan_yearly',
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

  it('uses the local encryption key and RustFS outside production', () => {
    const env = loadApiEnv(valid);
    expect(env.PROFILE_ENCRYPTION_KEYS).toBe(LOCAL_PROFILE_KEYS);
    expect(env.storage).toEqual(LOCAL_STORAGE);
    expect(env.STORAGE_DRIVER).toBe('s3');
  });

  it('checks profile encryption keys, and needs real ones in production', () => {
    expect(() => loadApiEnv({ ...valid, PROFILE_ENCRYPTION_KEYS: '1:short' })).toThrow(
      EnvValidationError,
    );
    const production = {
      ...valid,
      NODE_ENV: 'production',
      BETTER_AUTH_SECRET: 'x'.repeat(40),
      S3_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
      S3_BUCKET: 'resumes',
      S3_ACCESS_KEY_ID: 'id',
      S3_SECRET_ACCESS_KEY: 'secret',
      ...razorpay,
    };
    expect(() => loadApiEnv(production)).toThrow(EnvValidationError);
    expect(() =>
      loadApiEnv({ ...production, PROFILE_ENCRYPTION_KEYS: LOCAL_PROFILE_KEYS }),
    ).toThrow(EnvValidationError);
    const keys = `1:${randomBytes(32).toString('base64')}`;
    const env = loadApiEnv({ ...production, PROFILE_ENCRYPTION_KEYS: keys });
    expect(env.storage).toMatchObject({ bucket: 'resumes', accessKeyId: 'id' });
    expect(() =>
      loadApiEnv({ ...production, PROFILE_ENCRYPTION_KEYS: keys, S3_SECRET_ACCESS_KEY: '' }),
    ).toThrow(EnvValidationError);
  });

  it('allows in-memory storage only in tests', () => {
    expect(() => loadApiEnv({ ...valid, STORAGE_DRIVER: 'memory' })).toThrow(EnvValidationError);
    expect(
      loadApiEnv({ ...valid, NODE_ENV: 'test', STORAGE_DRIVER: 'memory' }).STORAGE_DRIVER,
    ).toBe('memory');
  });

  it('uses the fake billing provider by default, never in production', () => {
    expect(loadApiEnv(valid).BILLING_DRIVER).toBe('fake');
    const production = {
      ...valid,
      NODE_ENV: 'production',
      BETTER_AUTH_SECRET: 'x'.repeat(40),
      PROFILE_ENCRYPTION_KEYS: `1:${randomBytes(32).toString('base64')}`,
      S3_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
      S3_BUCKET: 'resumes',
      S3_ACCESS_KEY_ID: 'id',
      S3_SECRET_ACCESS_KEY: 'secret',
    };
    expect(() => loadApiEnv({ ...production, BILLING_DRIVER: 'fake' })).toThrow(EnvValidationError);
    expect(loadApiEnv({ ...production, ...razorpay }).BILLING_DRIVER).toBe('razorpay');
  });

  it('needs every Razorpay setting, and refuses live keys outside production', () => {
    expect(loadApiEnv({ ...valid, ...razorpay }).RAZORPAY_KEY_ID).toBe('rzp_test_example');
    expect(() => loadApiEnv({ ...valid, ...razorpay, RAZORPAY_WEBHOOK_SECRET: '' })).toThrow(
      EnvValidationError,
    );
    expect(() =>
      loadApiEnv({ ...valid, ...razorpay, RAZORPAY_KEY_ID: 'rzp_live_example' }),
    ).toThrow(EnvValidationError);
  });
});
