import { logLevelSchema, nodeEnvSchema, parseEnv } from '@trackfill/shared';
import { z } from 'zod';

/** The placeholder secret in .env.example; accepted locally, refused in production. */
export const LOCAL_AUTH_SECRET = 'local-dev-secret-not-for-production-use-0000';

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
  })
  .superRefine((env, context) => {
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
  });

export type ApiEnv = z.infer<typeof apiEnvSchema>;

/** Reads and validates the API's configuration; throws at startup if anything is wrong. */
export function loadApiEnv(source: Readonly<Record<string, string | undefined>>): ApiEnv {
  return parseEnv(apiEnvSchema, source);
}
