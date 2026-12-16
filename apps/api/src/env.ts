import { logLevelSchema, nodeEnvSchema, parseEnv } from '@trackfill/shared';
import { z } from 'zod';

import { parseKeyring } from './crypto/field-cipher.ts';

/** The placeholder secret in .env.example; accepted locally, refused in production. */
export const LOCAL_AUTH_SECRET = 'local-dev-secret-not-for-production-use-0000';

/** The local profile encryption key (ADR 0014); used when none is set outside production. */
export const LOCAL_PROFILE_KEYS = '1:dHJhY2tmaWxsLWxvY2FsLXByb2ZpbGUta2V5LTAwMDA=';

/** Object storage in compose.yaml (RustFS); used when no S3 settings are given outside production. */
export const LOCAL_STORAGE = {
  endpoint: 'http://127.0.0.1:9000',
  region: 'us-east-1',
  bucket: 'trackfill-resumes',
  accessKeyId: 'trackfill-local',
  secretAccessKey: 'trackfill-local-secret',
} as const;

const booleanFlag = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const optionalString = z
  .string()
  .optional()
  .transform((value) => (value === '' ? undefined : value));

const apiEnvSchema = z
  .object({
    NODE_ENV: nodeEnvSchema.default('development'),
    LOG_LEVEL: logLevelSchema.default('info'),
    API_HOST: z.string().min(1).default('127.0.0.1'),
    API_PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    WEB_ORIGIN: z.url(),
    DATABASE_URL: z.url(),
    REDIS_URL: z.url(),
    BETTER_AUTH_SECRET: z.string().min(32),
    GOOGLE_CLIENT_ID: optionalString,
    GOOGLE_CLIENT_SECRET: optionalString,
    TEST_AUTH: booleanFlag,
    PROFILE_ENCRYPTION_KEYS: optionalString,
    STORAGE_DRIVER: z.enum(['s3', 'memory']).default('s3'),
    S3_ENDPOINT: optionalString.pipe(z.url().optional()),
    S3_REGION: optionalString,
    S3_BUCKET: optionalString,
    S3_ACCESS_KEY_ID: optionalString,
    S3_SECRET_ACCESS_KEY: optionalString,
    BILLING_DRIVER: z.enum(['fake', 'razorpay']).default('fake'),
    RAZORPAY_KEY_ID: optionalString,
    RAZORPAY_KEY_SECRET: optionalString,
    RAZORPAY_WEBHOOK_SECRET: optionalString,
    RAZORPAY_PLAN_MONTHLY: optionalString,
    RAZORPAY_PLAN_YEARLY: optionalString,
  })
  .superRefine((env, context) => {
    checkProfileKeys(env, context);
    checkStorage(env, context);
    checkBilling(env, context);
    if (env.TEST_AUTH && env.NODE_ENV !== 'test') {
      context.addIssue({
        code: 'custom',
        path: ['TEST_AUTH'],
        message: 'TEST_AUTH is only allowed when NODE_ENV=test',
      });
    }
    if ((env.GOOGLE_CLIENT_ID === undefined) !== (env.GOOGLE_CLIENT_SECRET === undefined)) {
      context.addIssue({
        code: 'custom',
        path: ['GOOGLE_CLIENT_SECRET'],
        message: 'Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or neither',
      });
    }
    if (env.NODE_ENV === 'production' && env.BETTER_AUTH_SECRET === LOCAL_AUTH_SECRET) {
      context.addIssue({
        code: 'custom',
        path: ['BETTER_AUTH_SECRET'],
        message: 'The local placeholder secret cannot be used in production',
      });
    }
  })
  .transform((env) => ({
    ...env,
    PROFILE_ENCRYPTION_KEYS: env.PROFILE_ENCRYPTION_KEYS ?? LOCAL_PROFILE_KEYS,
    storage: {
      endpoint:
        env.S3_ENDPOINT ?? (env.NODE_ENV === 'production' ? undefined : LOCAL_STORAGE.endpoint),
      region: env.S3_REGION ?? LOCAL_STORAGE.region,
      bucket: env.S3_BUCKET ?? LOCAL_STORAGE.bucket,
      accessKeyId: env.S3_ACCESS_KEY_ID ?? LOCAL_STORAGE.accessKeyId,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? LOCAL_STORAGE.secretAccessKey,
    },
    razorpay: razorpaySettings(env),
  }));

interface RawEnv {
  readonly NODE_ENV: string;
  readonly PROFILE_ENCRYPTION_KEYS?: string | undefined;
  readonly STORAGE_DRIVER: string;
  readonly S3_BUCKET?: string | undefined;
  readonly S3_ACCESS_KEY_ID?: string | undefined;
  readonly S3_SECRET_ACCESS_KEY?: string | undefined;
}

function checkProfileKeys(env: RawEnv, context: z.RefinementCtx): void {
  const keys = env.PROFILE_ENCRYPTION_KEYS;
  const path = ['PROFILE_ENCRYPTION_KEYS'];
  if (env.NODE_ENV === 'production' && (keys === undefined || keys === LOCAL_PROFILE_KEYS)) {
    context.addIssue({
      code: 'custom',
      path,
      message: 'Set real profile encryption keys in production',
    });
    return;
  }
  if (keys === undefined) return;
  try {
    parseKeyring(keys);
  } catch (error) {
    context.addIssue({ code: 'custom', path, message: (error as Error).message });
  }
}

function checkStorage(env: RawEnv, context: z.RefinementCtx): void {
  if (env.STORAGE_DRIVER === 'memory' && env.NODE_ENV !== 'test') {
    context.addIssue({
      code: 'custom',
      path: ['STORAGE_DRIVER'],
      message: 'STORAGE_DRIVER=memory is only allowed when NODE_ENV=test',
    });
  }
  if (env.NODE_ENV !== 'production' || env.STORAGE_DRIVER === 'memory') return;
  for (const name of ['S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const) {
    if (env[name] === undefined) {
      context.addIssue({
        code: 'custom',
        path: [name],
        message: `${name} is required in production`,
      });
    }
  }
}

const RAZORPAY_SETTINGS = [
  'RAZORPAY_KEY_ID',
  'RAZORPAY_KEY_SECRET',
  'RAZORPAY_WEBHOOK_SECRET',
  'RAZORPAY_PLAN_MONTHLY',
  'RAZORPAY_PLAN_YEARLY',
] as const;

interface BillingEnv {
  readonly NODE_ENV: string;
  readonly BILLING_DRIVER: string;
  readonly RAZORPAY_KEY_ID?: string | undefined;
  readonly RAZORPAY_KEY_SECRET?: string | undefined;
  readonly RAZORPAY_WEBHOOK_SECRET?: string | undefined;
  readonly RAZORPAY_PLAN_MONTHLY?: string | undefined;
  readonly RAZORPAY_PLAN_YEARLY?: string | undefined;
}

/** The fake provider never runs in production; live keys never run outside it (ADR 0021). */
function checkBilling(env: BillingEnv, context: z.RefinementCtx): void {
  const production = env.NODE_ENV === 'production';
  if (env.BILLING_DRIVER === 'fake') {
    if (production) {
      context.addIssue({
        code: 'custom',
        path: ['BILLING_DRIVER'],
        message: 'BILLING_DRIVER=fake is not allowed in production',
      });
    }
    return;
  }
  for (const name of RAZORPAY_SETTINGS) {
    if (env[name] === undefined) {
      context.addIssue({
        code: 'custom',
        path: [name],
        message: `${name} is required with BILLING_DRIVER=razorpay`,
      });
    }
  }
  if (!production && env.RAZORPAY_KEY_ID?.startsWith('rzp_live_') === true) {
    context.addIssue({
      code: 'custom',
      path: ['RAZORPAY_KEY_ID'],
      message: 'Live Razorpay keys are only allowed in production; use rzp_test_ keys',
    });
  }
}

/** Razorpay's settings, complete whenever BILLING_DRIVER=razorpay (checked by checkBilling). */
function razorpaySettings(env: BillingEnv) {
  if (env.BILLING_DRIVER !== 'razorpay') return undefined;
  return {
    keyId: env.RAZORPAY_KEY_ID ?? '',
    keySecret: env.RAZORPAY_KEY_SECRET ?? '',
    webhookSecret: env.RAZORPAY_WEBHOOK_SECRET ?? '',
    plans: { month: env.RAZORPAY_PLAN_MONTHLY ?? '', year: env.RAZORPAY_PLAN_YEARLY ?? '' },
  };
}

export type ApiEnv = z.infer<typeof apiEnvSchema>;

/** Reads and validates the API's configuration; throws at startup if anything is wrong. */
export function loadApiEnv(source: Readonly<Record<string, string | undefined>>): ApiEnv {
  return parseEnv(apiEnvSchema, source);
}
